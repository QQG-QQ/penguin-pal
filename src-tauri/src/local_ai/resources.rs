use super::*;
use std::sync::atomic::{AtomicU64, Ordering as Order};

const GIB: u64 = 1 << 30;
const PAUSE: u64 = 2 * GIB;
const RESUME: u64 = 3 * GIB;
static LOW: AtomicBool = AtomicBool::new(false);

fn pressure(available: u64, paused: bool) -> bool {
    available < if paused { RESUME } else { PAUSE }
}

pub(crate) fn memory_pressure() -> bool {
    if let Some(available) = available_ram() {
        LOW.store(pressure(available, LOW.load(Order::Relaxed)), Order::Relaxed);
    }
    LOW.load(Order::Relaxed)
}

// SystemPerformanceInformation exposes a cumulative count of dirty pages written
// to paging files, separate from mapped-file writes. Report system-wide logical
// bytes, not NAND writes. This build targets Windows x64 (4 KiB base pages).
#[cfg(all(windows, target_arch = "x86_64"))]
fn page_counter() -> Option<u32> {
    #[link(name = "ntdll")]
    extern "system" {
        fn NtQuerySystemInformation(class: u32, data: *mut u64, size: u32, written: *mut u32) -> i32;
    }
    let mut info = [0u64; 128];
    let mut written = 0u32;
    // SAFETY: aligned, oversized storage for the version-dependent tail. The stable
    // prefix has 4 LARGE_INTEGERs and 16 ULONGs before DirtyPagesWriteCount.
    let rc = unsafe {
        NtQuerySystemInformation(2, info.as_mut_ptr(), std::mem::size_of_val(&info) as u32, &mut written)
    };
    (rc == 0 && written >= 112).then_some(info[12] as u32)
}
#[cfg(not(all(windows, target_arch = "x86_64")))]
fn page_counter() -> Option<u32> { None }

fn paging() -> Option<u64> {
    // Extend the 32-bit counter across rollovers observed by this process.
    static LAST: AtomicU64 = AtomicU64::new(0);
    let current = u64::from(page_counter()?);
    let mut last = LAST.load(Order::Relaxed);
    loop {
        let delta = current.wrapping_sub(last) & 0xffff_ffff;
        if last != 0 && delta > 0x8000_0000 { return Some(last * 4096); }
        match LAST.compare_exchange_weak(last,last+delta,Order::Relaxed,Order::Relaxed) {
            Ok(_) => return Some((last+delta)*4096),
            Err(next) => last=next,
        }
    }
}

fn placement(models: &Value) -> Value {
    let Some(rows) = models.as_array() else { return Value::Null };
    Value::Array(rows.iter().filter_map(|row| {
        let name = row["name"].as_str()?;
        let gpu = row["size_vram"].as_u64().zip(row["size"].as_u64())
            .filter(|(v,total)| *total > 0 && v <= total)
            .map(|(v,total)| ((v as u128 * 100) / total as u128) as u64);
        Some(json!({"name":name, "gpu":gpu}))
    }).collect())
}

pub(crate) async fn sample(root: &Path) -> Result<Value, String> {
    let cfg = Settings::load(root)?;
    let dir = cfg.dir();
    let hw = tauri::async_runtime::spawn_blocking(move || hardware(&dir));
    let models = if cfg.external || owned() {
        get(cfg.base(), "ps").await.ok().map(|r|placement(&r["models"]))
    } else { Some(json!([])) };
    let mut data = hw.await.map_err(error)?;
    data["models"] = json!(models);
    data["pageBytes"] = json!(paging());
    data["low"] = json!(memory_pressure());
    data["pause"] = json!(PAUSE);
    data["resume"] = json!(RESUME);
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pressure_hysteresis_and_real_placement() {
        assert!(pressure(PAUSE-1,false));
        assert!(pressure(PAUSE,true));
        assert!(!pressure(PAUSE,false));
        assert!(!pressure(RESUME,true));
        let rows=placement(&json!([
            {"name":"partial","size":1000,"size_vram":999},
            {"name":"full","size":10,"size_vram":10},
            {"name":"missing","size":0},
            {"name":"cpu","size":10,"size_vram":0}
        ]));
        assert_eq!(rows[0]["gpu"],99);
        assert_eq!(rows[1]["gpu"],100);
        assert!(rows[2]["gpu"].is_null());
        assert_eq!(rows[3]["gpu"],0);
    }
    #[cfg(all(windows,target_arch="x86_64"))]
    #[test]
    fn windows_counters_are_readable() {
        assert!(available_ram().is_some_and(|n| n>0));
        let before=paging().unwrap();
        assert!(paging().unwrap()>=before);
    }
}
