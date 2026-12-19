$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$ae=[Windows.Automation.AutomationElement]
$scope=[Windows.Automation.TreeScope]
$all=[Windows.Automation.Condition]::TrueCondition
$windows=$ae::RootElement.FindAll($scope::Children,$all)
if (!$env:PET_UI_ARG) {
 foreach($win in $windows){if($win.Current.Name){"Window "+$win.Current.Name}}
 exit 0
}
$p=ConvertFrom-Json -InputObject $env:PET_UI_ARG
$matchesWin=@($windows | Where-Object {$_.Current.Name -ceq $p.window})
if(!$p.window -or $matchesWin.Count -ne 1){exit 1}
if($p.op -eq 'ocr'){
 $read=Read-WindowText $matchesWin[0]
 if(!$read){exit 1}
 $read
 exit 0
}
$nodes=$matchesWin[0].FindAll($scope::Descendants,$all)
if($p.op -eq 'list'){
 $nodes | Where-Object {!$_.Current.IsPassword -and $_.Current.Name} | Select-Object -First 150 | ForEach-Object {$_.Current.ControlType.ProgrammaticName+' '+$_.Current.Name}
 exit 0
}
$target=@($nodes | Where-Object {!$_.Current.IsPassword -and $_.Current.Name -ceq $p.name})
if(!$p.name -or $target.Count -ne 1){exit 1}
if($p.op -eq 'click'){$target[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()}
elseif($p.op -eq 'set'){$target[0].GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue([string]$p.value)}
else {exit 1}
"OK"
