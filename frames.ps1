Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$app = "$env:LOCALAPPDATA\Programs\Edir-Tendaris\edir-tendaris.exe"
function Record($name) {
  Start-Sleep 3; $env:EDIR_DATA_DIR = "$pwd\data-$name"
  $frames = New-Object System.Collections.ArrayList
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process $app -PassThru
  while ($clock.ElapsedMilliseconds -lt 14000) {
    $t = $clock.ElapsedMilliseconds
    $m = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($m); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
    $s = New-Object System.Drawing.Bitmap $m, 205, 154; $m.Dispose()
    [void]$frames.Add(@($t, $s))
    Start-Sleep -Milliseconds 40
  }
  Stop-Process -Id $p.Id -Force; Start-Sleep 2
  $keep = New-Object System.Collections.ArrayList; $prev = $null
  foreach ($f in $frames) {
    $sum = 0; for ($x = 4; $x -lt 205; $x += 9) { for ($y = 4; $y -lt 154; $y += 9) { $c = $f[1].GetPixel($x, $y); $sum = ($sum * 31 + $c.R + 3 * $c.G + 7 * $c.B) % 1000003 } }
    if ($sum -ne $prev) { [void]$keep.Add($f) }; $prev = $sum
  }
  "$name frames: $($frames.Count), different: $($keep.Count), at: $(($keep | % { $_[0] }) -join ' ')"
  $take = $keep | Select-Object -First 42
  $sheet = New-Object System.Drawing.Bitmap (205 * 7), (154 * 6); $g = [System.Drawing.Graphics]::FromImage($sheet); $font = New-Object System.Drawing.Font 'Arial', 11; $i = 0
  foreach ($f in $take) { $x = 205 * ($i % 7); $y = 154 * [Math]::Floor($i / 7); $g.DrawImage($f[1], $x, $y); $g.DrawString("$($f[0])", $font, [System.Drawing.Brushes]::Lime, $x + 3, $y + 3); $i++ }
  $o = New-Object System.IO.MemoryStream; $sheet.Save($o, [System.Drawing.Imaging.ImageFormat]::Jpeg); "SHOT-$name-2:" + [Convert]::ToBase64String($o.ToArray())
}
foreach ($v in 'v1.5.1', 'v1.6.0') {
  gh release download $v -R $env:GITHUB_REPOSITORY -p "*.exe" -D $v
  Start-Process (Get-ChildItem $v\*.exe).FullName -ArgumentList '/S' -Wait
  $out = Record "warm-$v"; $out[0]
  $out = Record $v; $out[0]; $out[1]
  if ($v -eq 'v1.6.0') {
    New-Item -ItemType Directory -Force "data-windowed" | Out-Null; Copy-Item "data-$v\*" "data-windowed" -Recurse -Force
    python -c "import sqlite3; c=sqlite3.connect(r'data-windowed/app.db'); print([r[0] for r in c.execute('select name from sqlite_master')]); c.execute(\"insert or replace into settings(scope,key,value) values('','window','window')\"); c.commit()"
    $out = Record 'windowed'; $out[0]; $out[1]
  }
}
