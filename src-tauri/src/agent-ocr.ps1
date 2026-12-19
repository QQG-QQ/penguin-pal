function Read-WindowBitmap([Drawing.Bitmap]$Bitmap) {
 Add-Type -AssemblyName System.Runtime.WindowsRuntime
 $null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
 $null=[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Foundation,ContentType=WindowsRuntime]
 $null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
 $null=[Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
 function Wait-WinOperation($Operation,$Type){
   $method=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'} | Select-Object -First 1
   $task=$method.MakeGenericMethod($Type).Invoke($null,@($Operation))
   if(!$task.Wait(15000)){throw 'OCR timeout'}
   $task.Result
 }
 $engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
 if(!$engine){throw 'No OCR language installed'}
 $mem=New-Object IO.MemoryStream
 $Bitmap.Save($mem,[Drawing.Imaging.ImageFormat]::Png)
 $mem.Position=0
 $stream=[System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($mem)
 $decoder=Wait-WinOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
 $image=Wait-WinOperation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
 $result=Wait-WinOperation ($engine.RecognizeAsync($image)) ([Windows.Media.Ocr.OcrResult])
 $result.Text
}
function Read-WindowText($Window) {
 Add-Type -AssemblyName System.Drawing
 Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class PetWindow { [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint flags); }'
 $rect=$Window.Current.BoundingRectangle
 $handle=[IntPtr]$Window.Current.NativeWindowHandle
 if(!$handle -or $rect.Width -gt 4096 -or $rect.Height -gt 4096){throw 'Invalid window'}
 $bitmap=New-Object Drawing.Bitmap([int]$rect.Width,[int]$rect.Height)
 $graphics=[Drawing.Graphics]::FromImage($bitmap)
 $dc=$graphics.GetHdc()
 try {if(![PetWindow]::PrintWindow($handle,$dc,2)){throw 'Capture failed'}}
 finally {$graphics.ReleaseHdc($dc);$graphics.Dispose()}
 Read-WindowBitmap $bitmap
}
