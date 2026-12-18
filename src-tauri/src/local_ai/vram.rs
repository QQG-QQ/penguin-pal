//! Dedicated GPU memory for the managed Ollama job. This is a process total,
//! not a per-weight measurement. Some runners report only KV memory in /api/ps.
#[cfg(any(windows, test))]
fn member(instance: &str, ids: &[u32]) -> bool {
    instance
        .strip_prefix("pid_")
        .and_then(|s| s.split_once('_'))
        .and_then(|(pid, _)| pid.parse::<u32>().ok())
        .is_some_and(|pid| ids.contains(&pid))
}

#[cfg(windows)]
pub(super) fn dedicated(ids: &[u32]) -> Option<u64> {
    use windows::{
        core::{w, PCWSTR},
        Win32::System::Performance::*,
    };
    struct Query(PDH_HQUERY);
    impl Drop for Query {
        fn drop(&mut self) {
            // SAFETY: the unique query owner closes its own counters.
            unsafe {
                let _ = PdhCloseQuery(self.0);
            }
        }
    }
    if ids.is_empty() {
        return None;
    }
    // SAFETY: PDH owns the counter until the query is closed. Array storage
    // is aligned for its element type and retained while reading name pointers.
    unsafe {
        let mut raw = PDH_HQUERY::default();
        if PdhOpenQueryW(PCWSTR::null(), 0, &mut raw) != 0 {
            return None;
        }
        let q = Query(raw);
        let mut counter = PDH_HCOUNTER::default();
        if PdhAddEnglishCounterW(
            q.0,
            w!("\\GPU Process Memory(*)\\Dedicated Usage"),
            0,
            &mut counter,
        ) != 0
            || PdhCollectQueryData(q.0) != 0
        {
            return None;
        }
        for _ in 0..2 {
            let (mut bytes, mut count) = (0, 0);
            if PdhGetFormattedCounterArrayW(counter, PDH_FMT_LARGE, &mut bytes, &mut count, None)
                != PDH_MORE_DATA
                || bytes == 0
                || bytes > 16 * 1024 * 1024
            {
                return None;
            }
            let mut data = vec![
                PDH_FMT_COUNTERVALUE_ITEM_W::default();
                (bytes as usize)
                    .div_ceil(std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>())
            ];
            let status = PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT_LARGE,
                &mut bytes,
                &mut count,
                Some(data.as_mut_ptr()),
            );
            if status == PDH_MORE_DATA {
                continue;
            }
            if status != 0 {
                return None;
            }
            let mut total = 0u64;
            for row in data.get(..count as usize)? {
                if row.FmtValue.CStatus > 1 || row.szName.is_null() {
                    continue;
                }
                if member(&row.szName.to_string().ok()?, ids) {
                    total = total.checked_add(row.FmtValue.Anonymous.largeValue.max(0) as u64)?;
                }
            }
            return (total > 0).then_some(total);
        }
    }
    None
}

pub(super) async fn sample() -> Option<u64> {
    #[cfg(windows)]
    {
        let ids = super::runtime::server_members()?;
        tauri::async_runtime::spawn_blocking(move || dedicated(&ids))
            .await
            .ok()
            .flatten()
    }
    #[cfg(not(windows))]
    None
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn selects_only_managed_processes() {
        assert!(member("pid_120_luid_0x000_phys_0", &[12, 120]));
        assert!(!member("pid_120_luid_0x000_phys_0", &[12]));
        assert!(!member("_Total", &[12]));
    }
    #[cfg(windows)]
    #[test]
    #[ignore = "requires a process currently using dedicated VRAM"]
    fn measure_gpu_process() {
        let pid = std::env::var("PP_GPU_TEST_PID").unwrap().parse().unwrap();
        let bytes = dedicated(&[pid]).expect("PDH returned no GPU data");
        println!("PDH sample {pid} {bytes} bytes");
    }
}
