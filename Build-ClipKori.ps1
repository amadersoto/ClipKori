$ErrorActionPreference='Stop'
$here=Split-Path -Parent $MyInvocation.MyCommand.Path
$ver='33.4.11'
$out=Join-Path $here 'ClipKori-Portable'
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName System.IO.Compression.FileSystem

Write-Host "1/3 Downloading Electron $ver (~115 MB)..."
$zip=Join-Path $env:TEMP "electron-$ver.zip"
Invoke-WebRequest "https://github.com/electron/electron/releases/download/v$ver/electron-v$ver-win32-x64.zip" -OutFile $zip
if(Test-Path $out){Remove-Item $out -Recurse -Force}
Expand-Archive $zip $out
Rename-Item (Join-Path $out 'electron.exe') 'ClipKori.exe'
Remove-Item (Join-Path $out 'resources\default_app.asar') -ErrorAction SilentlyContinue
Copy-Item (Join-Path $here 'app') (Join-Path $out 'resources\app') -Recurse
Remove-Item $zip

Write-Host "2/3 Downloading FFmpeg (GPU encoders, ~150 MB)..."
$fz=Join-Path $env:TEMP 'ffmpeg-win64.zip'
Invoke-WebRequest 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip' -OutFile $fz
$dest=Join-Path $out 'resources\ffmpeg'
New-Item -ItemType Directory -Force $dest | Out-Null
$za=[IO.Compression.ZipFile]::OpenRead($fz)
try{
  $e=$za.Entries | Where-Object { $_.FullName -like '*/bin/ffmpeg.exe' } | Select-Object -First 1
  if(-not $e){throw 'ffmpeg.exe not found in the archive'}
  [IO.Compression.ZipFileExtensions]::ExtractToFile($e,(Join-Path $dest 'ffmpeg.exe'),$true)
}finally{$za.Dispose()}
Remove-Item $fz

Write-Host "3/3 Done! Run $out\ClipKori.exe. You can move this folder anywhere."
