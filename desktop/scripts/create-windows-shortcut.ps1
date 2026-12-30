$ErrorActionPreference = 'Stop'
$desktopRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$exe = Join-Path $desktopRoot 'node_modules\electron\dist\electron.exe'
foreach ($file in @($exe, (Join-Path $desktopRoot 'dist\index.html'))) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Missing $file. Run npm ci and npm run build in $desktopRoot first."
    }
}

$link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Stark Desktop (Dev).lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
if ((Test-Path -LiteralPath $link) -and $shortcut.TargetPath -ne $exe) {
    throw "Another checkout already owns $link"
}

# Use the same built-in artwork as the development window.
Add-Type -AssemblyName System.Drawing
$profileRoot = if ($env:STARK_DEV_HOME) { $env:STARK_DEV_HOME } else { (Split-Path $desktopRoot -Parent) + '-Data' }
[IO.Directory]::CreateDirectory($profileRoot) | Out-Null
$iconPath = Join-Path $profileRoot 'stark-dev.ico'
$image = [Drawing.Image]::FromFile((Join-Path $desktopRoot 'assets\logos\dock-si-dark.png'))
$bitmap = [Drawing.Bitmap]::new($image, 256, 256)
$png = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new([IO.File]::Create($iconPath))
try {
    $bitmap.Save($png, [Drawing.Imaging.ImageFormat]::Png)
    # ICO header and one 256 x 256, 32-bit PNG directory entry.
    $writer.Write([byte[]](0,0,1,0,1,0, 0,0,0,0,1,0,32,0))
    $writer.Write([int]$png.Length)
    $writer.Write([int]22)
    $writer.Write($png.ToArray())
} finally {
    $writer.Dispose()
    $png.Dispose()
    $bitmap.Dispose()
    $image.Dispose()
}

$shortcut.TargetPath = $exe
$shortcut.Arguments = '"' + $desktopRoot + '"'
$shortcut.WorkingDirectory = $desktopRoot
$shortcut.Description = "S.T.A.R.K. Desktop - $desktopRoot"
$shortcut.IconLocation = "$iconPath,0"
$shortcut.Save()
Write-Output $link
