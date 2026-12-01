# Makes the Microsoft Store tile images in build\appx from assets\icon.png.
# Without them electron-builder uses its gray sample tiles, which Store certification flags.
# Run from the project folder on Windows: powershell -File build\make-store-tiles.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Image]::FromFile((Resolve-Path 'assets\icon.png'))
$out = 'build\appx'
New-Item -ItemType Directory -Force -Path $out | Out-Null

function Tile([string]$name, [int]$w, [int]$h, [double]$fill) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $side = [int][Math]::Round([Math]::Min($w, $h) * $fill)
  $x = [int](($w - $side) / 2); $y = [int](($h - $side) / 2)
  $g.DrawImage($src, $x, $y, $side, $side)
  $g.Dispose()
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

foreach ($s in @(@{ n = ''; k = 1.0 }, @{ n = '.scale-200'; k = 2.0 })) {
  $k = $s.k; $n = $s.n
  Tile "StoreLogo$n.png"           ([int](50 * $k))  ([int](50 * $k))  1.0
  Tile "Square44x44Logo$n.png"     ([int](44 * $k))  ([int](44 * $k))  1.0
  Tile "Square150x150Logo$n.png"   ([int](150 * $k)) ([int](150 * $k)) 0.66
  Tile "Wide310x150Logo$n.png"     ([int](310 * $k)) ([int](150 * $k)) 0.66
  Tile "SmallTile$n.png"           ([int](71 * $k))  ([int](71 * $k))  0.75
  Tile "LargeTile$n.png"           ([int](310 * $k)) ([int](310 * $k)) 0.6
}
# Taskbar and Start list icons without the tile plate.
foreach ($t in 16, 24, 32, 48, 256) {
  Tile "Square44x44Logo.targetsize-$t.png" $t $t 1.0
  Tile "Square44x44Logo.targetsize-${t}_altform-unplated.png" $t $t 1.0
}
$src.Dispose()
Get-ChildItem $out | ForEach-Object { Write-Host $_.Name }
