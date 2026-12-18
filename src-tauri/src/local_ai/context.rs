use super::*;

// Same conservative estimate as the store. Reserve workspace and headroom.
// GPU first, use a fraction of available RAM only when the weights don't fit.
pub(super) fn window(m: &Value, h: &Value) -> u64 {
    let gib = 1073741824.0;
    let size = m["size"].as_u64().unwrap_or(0) as f64;
    let cap = m["context"].as_u64().filter(|n| *n > 0).unwrap_or(8192);
    let gpu = h["vfree"].as_f64().unwrap_or_default();
    let ram = h["available"].as_f64().unwrap_or_default();
    if size == 0.0 || gpu + ram == 0.0 {
        return cap.min(4096);
    }
    let base = size * 1.10 + 0.65 * gib;
    let budget = if gpu == 0.0 && h["vram"].as_u64().unwrap_or_default() == 0 {
        ram * 0.55
    } else if gpu * 0.92 >= base + 0.375 * gib {
        gpu * 0.92
    } else {
        (gpu * 0.92 + ram * 0.55).min(base + 0.375 * gib)
    };
    let per_token = m["kvBytes"].as_u64().filter(|n| *n > 0).unwrap_or(98304) as f64;
    let tokens = ((budget - base) / per_token) as u64;
    cap.min(1u64 << tokens.max(2048).ilog2())
}
pub(super) fn snapshot(cfg: &Settings) -> Value {
    let mut hw = hardware(&cfg.dir());
    #[cfg(windows)]
    if !cfg.external {
        if let Some(bytes) = runtime::server_members().and_then(|ids| vram::dedicated(&ids)) {
            if let (Some(f), Some(total)) = (hw["vfree"].as_u64(), hw["vram"].as_u64()) {
                hw["vfree"] = json!(total.min(f.saturating_add(bytes)));
            }
        }
    }
    hw
}
pub(super) fn kv_bytes(info: &Value) -> Option<u64> {
    let arch = info["general.architecture"].as_str()?;
    let get = |key: &str| info[format!("{arch}.{key}")].as_u64().filter(|v| *v > 0);
    let layers = get("block_count")?;
    // Recurrent layers maintain fixed-size state, not a KV pair per token.
    let layers = info[format!("{arch}.attention.recurrent_layers")]
        .as_array()
        .filter(|a| a.len() as u64 == layers && a.iter().all(Value::is_boolean))
        .map(|a| a.iter().filter(|x| x.as_bool() == Some(false)).count() as u64)
        .unwrap_or(layers);
    let heads = get("attention.head_count_kv")?;
    let width = get("attention.key_length")
        .or_else(|| get("embedding_length")?.checked_div(get("attention.head_count")?))?;
    let value = get("attention.value_length").unwrap_or(width);
    layers
        .checked_mul(heads)?
        .checked_mul(width.checked_add(value)?)?
        .checked_mul(2)
        .map(|n| n.max(32768))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hybrid_metadata_is_architecture_independent() {
        let mut info = json!({"general.architecture":"example","example.block_count":32,
          "example.attention.head_count_kv":4,"example.attention.key_length":256});
        assert_eq!(kv_bytes(&info), Some(131072));
        info["example.attention.recurrent_layers"] =
            json!((0..32).map(|n| n % 4 != 3).collect::<Vec<_>>());
        assert_eq!(kv_bytes(&info), Some(32768));
        let g = 1u64 << 30;
        let model = json!({"size":10449218124u64,"kvBytes":kv_bytes(&info),"context":262144});
        assert_eq!(window(&model, &json!({"vfree":14*g})), 32768);
    }
    #[test]
    fn scales_with_capacity_and_respects_model_limit() {
        let g = 1_u64 << 30;
        let mut m = json!({"size":7*g,"context":131072});
        let h = json!({"vfree":15*g,"available":8*g});
        assert!(window(&m, &h) > window(&m, &json!({"vfree":10*g})));
        assert!(window(&m, &json!({"available":24*g})) > 4096);
        m["context"] = json!(1536);
        assert_eq!(window(&m, &h), 1536);
        assert_eq!(window(&m, &Value::Null), 1536);
    }
}
