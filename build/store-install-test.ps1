# Installs the Store package for real on the build machine and checks what Windows does with it.
# Run by .github/workflows/store-msix.yml after the package is built. Never run on a real PC:
# it trusts a throwaway test certificate and deletes %APPDATA%\EF Tools and %APPDATA%\ef-komanda.
#
# What it proves (the results file is attached to the Partner Center resubmission):
#   1. The installed Store app writes the shared book to the REAL %APPDATA%\EF Tools, where an
#      ordinary (unpackaged) program can see it, and nothing of it goes to the private copy.
#   2. Everything else the Store app writes under AppData (its own settings folder, %APPDATA%\ef-komanda)
#      still goes to the private, virtualized copy: the exception covers one folder only.
#   3. An outside program and the Store app read and write the same book file, both ways.
#   4. The two writing at the same time leave the book whole, with nothing lost.
#   5. Uninstalling the Store app leaves the shared book in place for the other apps.
param(
  [Parameter(Mandatory)] [string] $Appx,
  [Parameter(Mandatory)] [string] $Publisher,
  [string] $Out = 'evidence\store-install-test.txt'
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
$log = [System.Collections.Generic.List[string]]::new()
function Say([string] $s) { Write-Host $s; $log.Add($s) }
function Save { $log | Set-Content -Encoding utf8 $Out }
$failed = 0
function Check([bool] $ok, [string] $what) {
  if ($ok) { Say "  PASS  $what" } else { Say "  FAIL  $what"; $script:failed++ }
}

$shared = Join-Path $env:APPDATA 'EF Tools'
$own = Join-Path $env:APPDATA 'ef-komanda' # Electron's settings folder (app name from package.json)
foreach ($d in $shared, $own) { if (Test-Path $d) { Remove-Item -Recurse -Force $d } }

$os = Get-CimInstance Win32_OperatingSystem
Say "EF Komanda Store package: installed-package test"
Say "Date (UTC): $((Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm'))"
Say "Windows: $($os.Caption) $($os.Version) (build $([Environment]::OSVersion.Version.Build))"
Say "Package file: $(Split-Path $Appx -Leaf)"
Say ""

# A copy signed with a throwaway certificate whose subject matches the package publisher, only
# so Windows will install it here. The package uploaded to Partner Center is the unsigned original.
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $Publisher -CertStoreLocation Cert:\CurrentUser\My `
  -KeyUsage DigitalSignature -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
$cer = Join-Path $env:RUNNER_TEMP 'store-test.cer'
Export-Certificate -Cert $cert -FilePath $cer | Out-Null
Import-Certificate -FilePath $cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
$signed = Join-Path $env:RUNNER_TEMP 'komanda-store-test.appx'
Copy-Item $Appx $signed -Force
$signtool = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe' | Sort-Object FullName -Descending | Select-Object -First 1
& $signtool.FullName sign /fd SHA256 /sha1 $cert.Thumbprint $signed | Out-Null
if ($LASTEXITCODE) { throw 'signtool failed' }

Add-AppxPackage -Path $signed
$pkg = Get-AppxPackage | Where-Object { $_.Name -like '*EFKomanda*' } | Select-Object -First 1
if (-not $pkg) { throw 'The package did not install.' }
$private = Join-Path $env:LOCALAPPDATA "Packages\$($pkg.PackageFamilyName)\LocalCache\Roaming"
Say "Installed: $($pkg.PackageFullName)"
$manifest = Get-Content -Raw (Join-Path $pkg.InstallLocation 'AppxManifest.xml')
$virt = [regex]::Match($manifest, '<virtualization:FileSystemWriteVirtualization>[\s\S]*?</virtualization:FileSystemWriteVirtualization>').Value
Say "Virtualization declaration in the installed manifest:"
$virt -split "`n" | ForEach-Object { Say ('    ' + $_.TrimEnd()) }
Say ""

$alias = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\ef-komanda.exe'
# Komanda's unattended mode (what Task Scheduler runs for scheduled backups): opens the book,
# makes it if there is none, backs up if a place is set, folds the journal in, and exits.
function Run-Komanda([string] $why) {
  $p = Start-Process -FilePath $alias -ArgumentList '--backup' -PassThru
  $null = $p.Handle # keeps the exit code readable afterwards
  if (-not $p.WaitForExit(180000)) { $p.Kill(); throw "Komanda did not finish ($why)" }
  Say "  Store app ran ($why), exit code $($p.ExitCode)"
}
$node = (Get-Command node).Source
# An ordinary, unpackaged program (Node with the same SQLite module) looking at the real file.
# The script is written to a file in the project folder so it finds better-sqlite3 there.
function Db([string] $js) {
  $env:BOOK = Join-Path $shared 'ef-tools.db'
  $f = Join-Path (Get-Location) 'store-probe.tmp.js'
  Set-Content -Encoding utf8 $f ('const D = require("better-sqlite3"); const db = new D(process.env.BOOK); db.pragma("busy_timeout = 5000"); try { ' + $js + ' } finally { db.close(); }')
  $r = & $node $f
  $code = $LASTEXITCODE
  Remove-Item $f
  if ($code) { throw "outside program failed: $js" }
  return $r
}

Say "1. The Store app makes the shared book in the real %APPDATA%\EF Tools"
Run-Komanda 'first start'
Check (Test-Path (Join-Path $shared 'ef-tools.db')) "ef-tools.db is at $shared, visible to an ordinary program"
Check (-not (Test-Path (Join-Path $private 'EF Tools'))) 'nothing of EF Tools went to the private package copy'
Say ""

Say "2. Everything else the Store app writes in AppData stays private"
# The unattended mode above writes nothing of its own to AppData, so start the app normally,
# with its window, give it time to write its settings, then close it.
$gui = Start-Process -FilePath $alias -PassThru
Start-Sleep -Seconds 25
Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($pkg.InstallLocation, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
Start-Sleep -Seconds 3
Say "  Store app started with its window and was closed after 25 seconds"
if (Test-Path $private) {
  Say "  Written to the private copy ($private):"
  Get-ChildItem $private -Directory | ForEach-Object { Say "    $($_.Name)" }
}
Check (Test-Path (Join-Path $private 'ef-komanda')) "Komanda's own settings folder is in the private copy ($private\ef-komanda)"
Check (-not (Test-Path $own)) "and NOT in the real $own"
Say ""

Say "3. An outside program and the Store app use the same file, both ways"
Db ('db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES(''komanda_version'',''outside-probe'')").run();' +
  'db.prepare("INSERT INTO people(id,name,first,last) VALUES(''outside-probe'',''Outside Probe'',''Outside'',''Probe'')").run();' +
  'db.prepare("INSERT INTO productions(id,name,change_no,created) VALUES(''shared-prod'',''Night Train'',1,''2026-12-08'')").run();') | Out-Null
Run-Komanda 'after the outside program wrote'
$seen = Db ('console.log(db.prepare("SELECT v FROM meta WHERE k=''komanda_version''").get().v + "|" + db.prepare("SELECT COUNT(*) n FROM people WHERE id=''outside-probe''").get().n);')
$v, $probe = "$seen".Split('|')
$want = (Get-Content package.json -Raw | ConvertFrom-Json).version
Check ($v -eq $want) "the Store app wrote its version ($v) into the book the outside program had just changed"
Check ($probe -eq '1') "the outside program's record is still there after the Store app opened and saved the book"
Say ""

Say "4. The Store app and another program writing at the same time"
$n = 3000
$worker = Start-Process -FilePath $node -ArgumentList @('test\sharedbook-worker.js', 'wrangler', "`"$shared`"", $n, [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) `
  -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $env:RUNNER_TEMP 'worker.out')
$null = $worker.Handle
for ($i = 1; $i -le 3; $i++) { Run-Komanda "while the other program saves, run $i of 3" }
if (-not $worker.WaitForExit(300000)) { $worker.Kill(); throw 'The other program did not finish.' }
$w = Get-Content (Join-Path $env:RUNNER_TEMP 'worker.out') | Select-Object -Last 1 | ConvertFrom-Json
$res = Db ('console.log(db.pragma("integrity_check", { simple: true }) + "|" + db.prepare("SELECT COUNT(*) n FROM people WHERE id LIKE ''wrangler-%''").get().n);')
$integrity, $rows = "$res".Split('|')
Check ($worker.ExitCode -eq 0) "the other program finished its $n saves (exit $($worker.ExitCode), busy waits handled: $($w.busy))"
Check ($integrity -eq 'ok') "integrity_check: $integrity"
Check ([int]$rows -eq $n) "all $n records it saved are in the book ($rows)"
Say ""

Say "5. Uninstalling the Store app"
Remove-AppxPackage -Package $pkg.PackageFullName
Check (Test-Path (Join-Path $shared 'ef-tools.db')) 'the shared book stays for the other EF apps (expected: data outside the package is not removed)'
Check (-not (Test-Path (Join-Path $env:LOCALAPPDATA "Packages\$($pkg.PackageFamilyName)"))) "the Store app's private copy is removed"
Say ""

Say $(if ($failed) { "RESULT: $failed check(s) FAILED" } else { 'RESULT: all checks passed' })
Save
Remove-Item Cert:\CurrentUser\My\$($cert.Thumbprint) -ErrorAction SilentlyContinue
exit $failed
