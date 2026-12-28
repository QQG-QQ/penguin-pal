use tauri::WebviewWindow;
use std::{net::Ipv4Addr,time::Duration,io::Write,process::{Command,Stdio}};
fn system_voice(script:&str,input:&[u8])->Result<std::process::Output,String>{
    use std::os::windows::process::CommandExt;
    let mut child=Command::new(std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows")?).join(r"System32\WindowsPowerShell\v1.0\powershell.exe"))
        .args(["-NoProfile","-NonInteractive","-Command",script])
        .creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_|"无法打开系统语音")?;
    child.stdin.take().ok_or("语音输入不可用")?.write_all(input).map_err(|_|"语音输入失败")?;
    child.wait_with_output().map_err(|_|"语音任务失败".into())
}
fn synth(text:String)->Result<Vec<u8>,String>{
    let out=system_voice(include_str!("holo_voice.ps1"),text.as_bytes())?;
    if !out.status.success()||out.stdout.is_empty()||out.stdout.len()%2!=0{return Err("请安装 Windows 中文语音".into())}
    Ok(out.stdout)
}
#[tauri::command]
pub async fn holo_send(window:WebviewWindow,ip:String,pin:String,mode:u8,speech:String,motion:Option<String>)->Result<String,String>{
    super::main_only(&window)?;
    let motion_only=pin.len()==64&&pin.bytes().all(|b|b.is_ascii_hexdigit());
    let addr=address(&ip,(!motion_only).then_some(pin.as_str()))?;
    if motion_only&&!speech.is_empty(){return Err("朗读需要 PIN".into())}
    if mode>6{return Err("动作无效".into())}
    let client=client(8)?;
    let post=|path:&str|client.post(format!("http://{addr}/{path}")).header("X-Holo",&pin);
    let mut pet=post("pet");
    if let Some(sync)=motion.filter(|v|!v.is_empty()&&v.len()<=32&&v.bytes().all(|b|b.is_ascii_digit()||b==b':')){
        pet=pet.header("X-Motion",sync);
    }
    let response=pet.body(mode.to_string()).send().await.map_err(|_|"设备离线，正在重连")?;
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
fn address(ip:&str,pin:Option<&str>)->Result<Ipv4Addr,String>{
    let addr:Ipv4Addr=ip.parse().map_err(|_|"请输入局域网 IPv4")?;
    if !addr.is_private()||pin.is_some_and(|p|p.len()!=6||!p.bytes().all(|v|v.is_ascii_digit())){
        return Err("检查内网 IP 和六位 PIN".into())
    }
    Ok(addr)
}
fn client(seconds:u64)->Result<reqwest::Client,String>{
    reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(seconds)).connect_timeout(Duration::from_secs(2))
        .build().map_err(|_|"连接初始化失败".into())
}

#[tauri::command]
pub async fn holo_find(window:WebviewWindow)->Result<Vec<String>,String>{
    super::main_only(&window)?;
    tauri::async_runtime::spawn_blocking(||{
        use std::net::{SocketAddr,UdpSocket};
        let socket=UdpSocket::bind("0.0.0.0:0").map_err(|_|"无法发现设备")?;
        socket.set_read_timeout(Some(Duration::from_millis(200))).map_err(|_|"网络超时设置失败")?;
        let search=b"M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n";
        socket.send_to(search,"239.255.255.250:1900").map_err(|_|"局域网发现失败")?;
        let start=std::time::Instant::now();
        let mut found=Vec::new();
        let mut buf=[0;1024];
        while start.elapsed()<Duration::from_millis(1600)&&found.len()<16{
            if let Ok((n,SocketAddr::V4(from)))=socket.recv_from(&mut buf){
                let reply=String::from_utf8_lossy(&buf[..n]);
                let ip=from.ip().to_string();
                if from.ip().is_private()&&reply.starts_with("HTTP/1.1 200")&&reply.contains(" HOLO/")&&
                    reply.contains("uuid:5ce40f71-a821-4213-86ea-")&&!found.contains(&ip){found.push(ip)}
            }
        }
        Ok(found)
    }).await.map_err(|_|"设备发现任务失败")?
}

#[tauri::command]
pub async fn holo_device(window:WebviewWindow,ip:String,pin:String,op:String,key:String,hash:String,data:String)->Result<String,String>{
    use base64::{engine::general_purpose::STANDARD,Engine};
    super::main_only(&window)?;
    let addr=address(&ip,(op!="challenge").then_some(pin.as_str()))?;
    if !matches!(op.as_str(),"wall"|"cache"|"bind"|"unbind"|"challenge"|"info"|"hash"|"part"|"commit"|"ota"|"scan"|"night"|"switch"|"alarm"|"cancel"|"prev"|"next"|"screen"|"mic"){
        return Err("不支持的操作".into())
    }
    if key.len()>32||!key.bytes().all(|b|b.is_ascii_digit()||b"AB:".contains(&b))||
        hash.len()>64||!hash.bytes().all(|b|b.is_ascii_hexdigit())||
        data.len()>if op=="ota"{11200000}else{205000}{return Err("传输参数无效".into())}
    let bytes=STANDARD.decode(data).map_err(|_|"数据编码错误")?;
    let mut response=client(if op=="ota"{180}else{35})?.post(format!("http://{addr}/r5/{op}"))
        .header("X-Holo",pin).header("X-Clip",key).header("X-SHA256",hash)
        .body(bytes).send().await.map_err(|_|"设备连接超时")?;
    if !response.status().is_success(){
        return Err(match response.status().as_u16(){
            403=>"PIN 无效，请重新连接",404=>"请先更新 R5 固件",
            _ if op=="mic"=>"请先在屏幕上录音，结束后 30 秒内读取",
            _ if op=="ota"=>"请检查升级授权、镜像类型和分区",
            _=>"设备拒绝操作，请检查 SD 卡和目标槽"
        }.into())
    }
    let limit=match op.as_str(){"mic"=>128000,"screen"=>153600,_=>1024};
    let mut out=Vec::new();
    while let Some(chunk)=response.chunk().await.map_err(|_|"读取中断")?{
        if out.len()+chunk.len()>limit{return Err("设备响应过长".into())}
        out.extend_from_slice(&chunk);
    }
    if op=="mic"||op=="screen"{
        if out.len()!=limit{return Err("数据不完整".into())}
        if op=="screen"{return Ok(STANDARD.encode(out))}
        return tauri::async_runtime::spawn_blocking(move||recognize(out)).await.map_err(|_|"识别任务失败")?
    }
    String::from_utf8(out).map_err(|_|"设备响应格式错误".into())
}

fn recognize(samples:Vec<u8>)->Result<String,String>{
    let out=system_voice(include_str!("holo_listen.ps1"),&samples)?;
    let text=String::from_utf8_lossy(&out.stdout).trim().to_owned();
    if !out.status.success()||text.is_empty(){return Err("未识别到中文，请检查系统中文语音识别与麦克风".into())}
    Ok(text)
}
