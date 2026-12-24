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
# Taskbar and Start list icons without the tile plate. These are the final icon's own drawings at
# each size, taken out of assets\icon.ico byte for byte (R020; Branding R006), not the 512 px picture
# scaled down: the small sizes are drawn by hand and scaling loses their detail.
$ico = [IO.File]::ReadAllBytes((Resolve-Path 'assets\icon.ico'))
function IcoPng([int]$size) {
  $count = [BitConverter]::ToUInt16($ico, 4)
  for ($i = 0; $i -lt $count; $i++) {
    $e = 6 + 16 * $i
    $w = [int]$ico[$e]; if ($w -eq 0) { $w = 256 }
    $h = [int]$ico[$e + 1]; if ($h -eq 0) { $h = 256 }
    if ($w -ne $size -or $h -ne $size) { continue }
    $len = [BitConverter]::ToUInt32($ico, $e + 8)
    $off = [BitConverter]::ToUInt32($ico, $e + 12)
    $png = New-Object byte[] $len
    [Array]::Copy($ico, $off, $png, 0, $len)
    if ($png[0] -ne 0x89 -or $png[1] -ne 0x50 -or $png[2] -ne 0x4E -or $png[3] -ne 0x47) { throw "The $size px image in assets\icon.ico is not a PNG." }
    return ,$png
  }
  throw "assets\icon.ico has no $size px image."
}
foreach ($t in 16, 24, 32, 48, 256) {
  $png = IcoPng $t
  [IO.File]::WriteAllBytes((Join-Path (Resolve-Path $out) "Square44x44Logo.targetsize-$t.png"), $png)
  [IO.File]::WriteAllBytes((Join-Path (Resolve-Path $out) "Square44x44Logo.targetsize-${t}_altform-unplated.png"), $png)
}
$src.Dispose()
Get-ChildItem $out | ForEach-Object { Write-Host $_.Name }
