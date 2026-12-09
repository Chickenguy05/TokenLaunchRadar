param(
    [string]$Node = '.work/node22.exe',
    [string]$Snapshot = '.work/token-radar-01-kit/input/snapshot.json'
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    $snapshotFile = (Resolve-Path -LiteralPath $Snapshot).Path
    $work = (Resolve-Path -LiteralPath '.work').Path
    $runs = @(foreach ($pass in 1..2) {
        $target = (New-Item -ItemType Directory -Path (Join-Path $work ('verified-' + [guid]::NewGuid()))).FullName
        $timer = [Diagnostics.Stopwatch]::StartNew()
        $json = & $Node --permission '--allow-fs-read=*' "--allow-fs-write=$target" main.ts --input $snapshotFile --output $target
        if ($LASTEXITCODE -ne 0) { throw "Node failed on pass $pass ($LASTEXITCODE)" }
        $timer.Stop()
        $report = $json | ConvertFrom-Json
        [pscustomobject]@{
            output = $target
            elapsedMs = $timer.ElapsedMilliseconds
            peakMiB = [math]::Round($report.peakRssKib / 1024, 1)
        }
    })
    $manifest = Join-Path $work 'verification-runs.json'
    [IO.File]::WriteAllText($manifest, ($runs | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))
    & $Node scripts/verify.mjs $snapshotFile $manifest
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
