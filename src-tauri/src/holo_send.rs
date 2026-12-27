use tauri::WebviewWindow;
use std::{net::Ipv4Addr,time::Duration,io::Write,process::{Command,Stdio}};
fn synth(text:String)->Result<Vec<u8>,String>{
    use std::os::windows::process::CommandExt;
    let mut child=Command::new(std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows")?).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"))
        .args(["-NoProfile","-NonInteractive","-Command",include_str!("holo_voice.ps1")])
        .creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_|"无法打开系统语音")?;
    child.stdin.take().unwrap().write_all(text.as_bytes()).map_err(|_|"语音输入失败")?;
    let out=child.wait_with_output().map_err(|_|"语音输出失败")?;
    if !out.status.success()||out.stdout.is_empty()||out.stdout.len()%2!=0{return Err("请安装 Windows 中文语音".into())}
    Ok(out.stdout)
}
#[tauri::command]
pub async fn holo_send(window:WebviewWindow,ip:String,pin:String,mode:u8,speech:String)->Result<String,String>{
    super::main_only(&window)?;
    let addr:Ipv4Addr=ip.parse().map_err(|_|"请输入局域网 IPv4")?;
    if !addr.is_private()||pin.len()!=6||!pin.bytes().all(|v|v.is_ascii_digit())||mode>6{return Err("检查内网 IP 和六位 PIN".into())}
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(8)).connect_timeout(Duration::from_secs(2)).build().map_err(|_|"连接初始化失败")?;
    let post=|path:&str|client.post(format!("http://{addr}/{path}")).header("X-Holo",&pin);
    let response=post("pet").body(mode.to_string()).send().await.map_err(|_|"设备离线，正在重连")?;
    if response.status().as_u16()==403{return Err("PIN 无效，请重连".into())}
    if !response.status().is_success()||response.content_length().unwrap_or(99)>12{return Err("检查设备固件".into())}
    let state=response.text().await.map_err(|_|"读取失败")?;
    if !matches!(state.as_str(),"ready"|"music"|"voice"|"muted"){return Err("设备响应异常".into())}
    if speech.is_empty()||state!="ready"{return Ok(state)}
    let pcm=tauri::async_runtime::spawn_blocking(move||synth(speech.chars().take(96).collect())).await.map_err(|_|"语音任务失败")??;
    let r=post("voice").body(pcm).send().await.map_err(|_|"语音传输失败")?;
    if !r.status().is_success(){return Err("设备暂时无法朗读".into())}
    Ok("voice".into())
}