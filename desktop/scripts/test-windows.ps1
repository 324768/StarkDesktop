# Run from Windows PowerShell in the desktop checkout.
# Use -LiveDesktop to focus disposable WinForms fixtures during each round.
[CmdletBinding()]
param(
    [ValidateRange(1, 10)][int]$Rounds = 1,
    [switch]$LiveDesktop,
    [string]$LogDirectory = (Join-Path ([IO.Path]::GetTempPath()) ("stark-qa-" + [guid]::NewGuid().ToString('N')))
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne "Windows_NT") { throw "Run this suite on Windows." }
if (!$env:STARK_BACKEND_BIN -or !(Test-Path -LiteralPath $env:STARK_BACKEND_BIN -PathType Leaf)) {
    throw "Set STARK_BACKEND_BIN to a local Windows ACP executable."
}
$logRoot = [IO.Directory]::CreateDirectory($LogDirectory).FullName
$previousLive = $env:FREEDIVE_LIVE_TEST
$previousBench = $env:FREEDIVE_NATIVE_BENCH
$previousEncoding = [Console]::OutputEncoding
$results = [Collections.Generic.List[object]]::new()

function Invoke-StarkCheck {
    param([string]$Name, [string]$Command, [string[]]$CommandArgs)
    $log = Join-Path $logRoot "round-$round-$Name.txt"
    $timer = [Diagnostics.Stopwatch]::StartNew()
    # Native tools such as Vite can print warnings on stderr on success.
    $ErrorActionPreference = "Continue"
    & $Command @CommandArgs 2>&1 | Out-File -Encoding utf8 -FilePath $log
    $code = $LASTEXITCODE
    $ErrorActionPreference = "Stop"
    $row = [pscustomobject]@{ Round = $round; Check = $Name; Exit = $code; Ms = $timer.ElapsedMilliseconds; Log = $log }
    $results.Add($row)
    Write-Output ("Round {0}   {1}   exit={2}   {3}ms" -f $round, $Name, $code, $row.Ms)
    if ($code -ne 0) { Get-Content -LiteralPath $log -Encoding utf8 -Tail 12 }
    if ($code -ne 0 -and $Name -eq "build") { throw "Build failed. Refusing to test an older dist." }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $env:FREEDIVE_LIVE_TEST = if ($LiveDesktop) { "1" } else { "0" }
    $env:FREEDIVE_NATIVE_BENCH = "1"
    Write-Output "Stark QA logs: $logRoot"
    for ($round = 1; $round -le $Rounds; $round++) {
        Invoke-StarkCheck "types" node @("node_modules/typescript/bin/tsc", "--noEmit")
        Invoke-StarkCheck "build" npm.cmd @("run", "build")
        Invoke-StarkCheck "unit" node @("--test", "--test-concurrency=2", "--test-reporter=spec", "test/*.test.cjs", "test/*.test.mjs")
        Invoke-StarkCheck "chat" node @("test/workspace-chat-ui.smoke.cjs")
        Invoke-StarkCheck "picker" node @("test/model-picker.smoke.cjs")
        Invoke-StarkCheck "providers" node @("test/chief-electron.smoke.cjs", "--models")
        Invoke-StarkCheck "freedive-ui" node @("test/freedive-ui.smoke.cjs")
        Invoke-StarkCheck "team" node @("test/chief-electron.smoke.cjs")
        Invoke-StarkCheck "workspace" node @("test/chief-electron.smoke.cjs", "--workspace")
        Invoke-StarkCheck "freedive" node @("test/chief-electron.smoke.cjs", "--freedive")
        Invoke-StarkCheck "routing" node @("test/chief-routing.bench.cjs")
        Invoke-StarkCheck "workflow" node @("test/bot-chat-workflow.bench.cjs", "11")
        Invoke-StarkCheck "git" node @("scripts/bench-git-refresh.cjs")
        Invoke-StarkCheck "usage" node @("scripts/bench-usage.cjs")
    }
} finally {
    $env:FREEDIVE_LIVE_TEST = $previousLive
    $env:FREEDIVE_NATIVE_BENCH = $previousBench
    [Console]::OutputEncoding = $previousEncoding
    Pop-Location
    $results | Export-Csv -LiteralPath (Join-Path $logRoot 'summary.csv') -NoTypeInformation -Encoding utf8
}
if ($results | Where-Object { $_.Exit -ne 0 }) { throw "One or more Stark checks failed. See $logRoot" }
