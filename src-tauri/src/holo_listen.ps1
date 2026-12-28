$ErrorActionPreference='Stop'
$stream=[IO.MemoryStream]::new()
[Console]::OpenStandardInput().CopyTo($stream)
$stream.Position=0
Add-Type -AssemblyName System.Speech
$engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new([Globalization.CultureInfo]::GetCultureInfo('zh-CN'))
try {
    $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    $format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
    $engine.SetInputToAudioStream($stream,$format)
    $result=$engine.Recognize([TimeSpan]::FromSeconds(5))
    if($result){[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Console]::Write($result.Text)}
} finally {
    $engine.Dispose()
    $stream.Dispose()
}
