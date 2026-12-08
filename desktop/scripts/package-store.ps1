$ErrorActionPreference = 'Stop'
$desktop = Split-Path -Parent $PSScriptRoot
$root = Split-Path -Parent $desktop
$dist = Join-Path $root 'desktop-store-dist'
$unpacked = Join-Path $dist 'win-unpacked'
$version = (Get-Content -LiteralPath (Join-Path $desktop 'package.json') -Raw | ConvertFrom-Json).version
if (!(Test-Path -LiteralPath (Join-Path $unpacked 'Nashra.exe') -PathType Leaf) -or !(Test-Path -LiteralPath (Join-Path $unpacked 'resources\app.asar') -PathType Leaf)) { throw 'Missing Electron build.' }
$sdkTool = Get-Command MakeAppx.exe -ErrorAction SilentlyContinue
$makeAppx = if ($sdkTool) { $sdkTool.Source } else { $null }
if (!$makeAppx) {
    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
    if (Test-Path -LiteralPath $sdk) {
        $makeAppx = Get-ChildItem -LiteralPath $sdk -Directory | Where-Object { $_.Name -match '^10\.\d+\.\d+\.\d+$' } | Sort-Object { [version]$_.Name } -Descending | ForEach-Object { Join-Path $_.FullName 'x64\makeappx.exe' } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    }
}
if (!$makeAppx) { throw 'MakeAppx.exe not found. Run the Windows GitHub Actions workflow or install Windows SDK.' }
& node (Join-Path $desktop 'store-manifest.cjs') (Join-Path $unpacked 'AppxManifest.xml')
if ($LASTEXITCODE -ne 0) { throw 'Invalid Store identity.' }
Add-Type -AssemblyName System.Drawing
$assets = Join-Path $unpacked 'StoreAssets'
New-Item -ItemType Directory -Path $assets -Force | Out-Null
$logo = [System.Drawing.Image]::FromFile((Join-Path $desktop 'assets\logo.png'))
try {
    foreach ($item in @(@{name='StoreLogo.png';size=50}, @{name='Square44x44Logo.png';size=44}, @{name='Square150x150Logo.png';size=150})) {
        $bmp = New-Object System.Drawing.Bitmap -ArgumentList $item.size,$item.size
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
            $g.Clear([System.Drawing.Color]::FromArgb(16,17,18))
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.DrawImage($logo,0,0,$item.size,$item.size)
            $bmp.Save((Join-Path $assets $item.name),[System.Drawing.Imaging.ImageFormat]::Png)
        } finally { $g.Dispose(); $bmp.Dispose() }
    }
} finally { $logo.Dispose() }
$package = Join-Path $dist "Nashra-Store-$version-x64.msix"
& $makeAppx pack /d $unpacked /p $package /o
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $package -PathType Leaf)) { throw 'MakeAppx failed.' }
Get-FileHash -LiteralPath $package -Algorithm SHA256 | Format-List
Write-Host "Unsigned Store submission: $package. Not for direct public installation."
