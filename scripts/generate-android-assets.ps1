param(
  [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

Add-Type -AssemblyName System.Drawing

$sourcePath = Join-Path $ProjectRoot "build\icon.png"
$resources = Join-Path $ProjectRoot "android\app\src\main\res"
$source = [System.Drawing.Image]::FromFile($sourcePath)

function Save-Canvas {
  param(
    [int]$Width,
    [int]$Height,
    [string]$Target,
    [System.Drawing.Color]$Background,
    [double]$IconRatio
  )
  $bitmap = New-Object System.Drawing.Bitmap $Width, $Height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear($Background)
  $graphics.InterpolationMode =
    [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode =
    [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $graphics.PixelOffsetMode =
    [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $side = [int]([Math]::Round([Math]::Min($Width, $Height) * $IconRatio))
  $left = [int](($Width - $side) / 2)
  $top = [int](($Height - $side) / 2)
  $graphics.DrawImage($source, $left, $top, $side, $side)
  $bitmap.Save($Target, [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
}

function Save-RoundCanvas {
  param(
    [int]$Size,
    [string]$Target,
    [double]$IconRatio
  )
  $bitmap = New-Object System.Drawing.Bitmap $Size, $Size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.InterpolationMode =
    [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode =
    [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $roundBackground = New-Object System.Drawing.SolidBrush (
    [System.Drawing.ColorTranslator]::FromHtml("#0A84FF")
  )
  $graphics.FillEllipse($roundBackground, 0, 0, $Size, $Size)
  $clip = New-Object System.Drawing.Drawing2D.GraphicsPath
  $clip.AddEllipse(0, 0, $Size, $Size)
  $graphics.SetClip($clip)
  $side = [int]([Math]::Round($Size * $IconRatio))
  $left = [int](($Size - $side) / 2)
  $top = [int](($Size - $side) / 2)
  $graphics.DrawImage($source, $left, $top, $side, $side)
  $bitmap.Save($Target, [System.Drawing.Imaging.ImageFormat]::Png)
  $roundBackground.Dispose()
  $clip.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
}

$launcherSizes = @{
  "mipmap-mdpi" = 48
  "mipmap-hdpi" = 72
  "mipmap-xhdpi" = 96
  "mipmap-xxhdpi" = 144
  "mipmap-xxxhdpi" = 192
}

$adaptiveForegroundSizes = @{
  "mipmap-mdpi" = 108
  "mipmap-hdpi" = 162
  "mipmap-xhdpi" = 216
  "mipmap-xxhdpi" = 324
  "mipmap-xxxhdpi" = 432
}

foreach ($entry in $launcherSizes.GetEnumerator()) {
  Save-Canvas `
    -Width $entry.Value `
    -Height $entry.Value `
    -Target (Join-Path $resources "$($entry.Key)\ic_launcher.png") `
    -Background ([System.Drawing.Color]::Transparent) `
    -IconRatio 0.9
  Save-RoundCanvas `
    -Size $entry.Value `
    -Target (Join-Path $resources "$($entry.Key)\ic_launcher_round.png") `
    -IconRatio 0.9
}

foreach ($entry in $adaptiveForegroundSizes.GetEnumerator()) {
  Save-Canvas `
    -Width $entry.Value `
    -Height $entry.Value `
    -Target (Join-Path $resources "$($entry.Key)\ic_launcher_foreground.png") `
    -Background ([System.Drawing.Color]::Transparent) `
    -IconRatio 0.66
}

Get-ChildItem -LiteralPath $resources -Recurse -File -Filter "splash.png" |
  ForEach-Object {
    $current = [System.Drawing.Image]::FromFile($_.FullName)
    $width = $current.Width
    $height = $current.Height
    $current.Dispose()
    Save-Canvas `
      -Width $width `
      -Height $height `
      -Target $_.FullName `
      -Background ([System.Drawing.ColorTranslator]::FromHtml("#F5F5F7")) `
      -IconRatio 0.28
  }

$source.Dispose()
