# Builds the two Windows programs into build\. Run on Windows:
#     powershell -ExecutionPolicy Bypass -File windows\build.ps1
# Uses the C# compiler that is part of Windows. Microsoft's WebView2 library is downloaded from
# nuget.org, unless -WebView2 names a folder that already holds the two DLLs.
param([string]$WebView2)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$out = Join-Path $root 'build'
$work = Join-Path $out 'windows-temp'
$version = '1.2'
New-Item -ItemType Directory -Force $work | Out-Null

if (-not $WebView2) {
    $package = '1.0.4022.49'
    $zip = Join-Path $work 'webview2.zip'
    [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
    (New-Object Net.WebClient).DownloadFile("https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$package", $zip)
    Expand-Archive $zip (Join-Path $work 'webview2') -Force
    Copy-Item (Join-Path $work 'webview2\lib\net462\Microsoft.Web.WebView2.Core.dll') $work
    Copy-Item (Join-Path $work 'webview2\runtimes\win-x64\native\WebView2Loader.dll') $work
    $WebView2 = $work
}
$core = Join-Path $WebView2 'Microsoft.Web.WebView2.Core.dll'
$loader = Join-Path $WebView2 'WebView2Loader.dll'
foreach ($dll in $core, $loader) {
    $signature = Get-AuthenticodeSignature $dll
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "$dll is not signed by Microsoft" }
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
function Build-Game($Name, $Html, $Icon, $Exe) {
    $info = Join-Path $work 'AssemblyInfo.cs'
    @"
using System.Reflection;
[assembly: AssemblyTitle("$Name")]
[assembly: AssemblyProduct("$Name")]
[assembly: AssemblyVersion("$version.0.0")]
[assembly: AssemblyCopyright("Original game (c) Ing. Miroslav Nemecek, www.gemtree.com, freeware")]
"@ | Set-Content $info -Encoding UTF8
    & $csc /nologo /target:winexe /platform:x64 /optimize+ /warnaserror+ "/out:$out\$Exe" `
        "/win32icon:$PSScriptRoot\$Icon" "/win32manifest:$PSScriptRoot\app.manifest" `
        /reference:System.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll "/reference:$core" `
        "/resource:$root\$Html,game.html" "/resource:$core,Microsoft.Web.WebView2.Core.dll" "/resource:$loader,WebView2Loader.dll" `
        "$PSScriptRoot\Program.cs" $info
    if ($LASTEXITCODE) { throw "The compiler failed for $Name" }
    "Built build\$Exe"
}
Build-Game 'Stress Relief' 'StressRelief.html' 'AppIcon.ico' 'StressRelief-windows.exe'
Build-Game 'Stress Relief Christmas' 'StressReliefChristmas.html' 'AppIcon-christmas.ico' 'StressReliefChristmas-windows.exe'
Remove-Item -Recurse -Force $work
