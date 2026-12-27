$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Speech
$r=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.Encoding]::UTF8)
$t=$r.ReadToEnd()
$v=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$zh=$v.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.Name -like 'zh-*'} | Select-Object -First 1
if(!$zh){exit 2}
$v.SelectVoice($zh.VoiceInfo.Name)
$b=[IO.MemoryStream]::new()
$f=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$v.SetOutputToAudioStream($b,$f)
$v.Speak($t)
$v.Dispose()
$raw=$b.ToArray()
[Console]::OpenStandardOutput().Write($raw,0,[Math]::Min(960000,$raw.Length))