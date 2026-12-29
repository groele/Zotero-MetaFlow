# The debugger launcher can exit before its Zotero child. Only match a host
# created for this invocation with both of this checkout's exact test paths.
param(
    [Parameter(Mandatory = $true)][long] $StartedAt,
    [switch] $CheckOnly
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\.scaffold\test'))
$profile = [Regex]::Escape((Join-Path $root 'profile'))
$data = [Regex]::Escape((Join-Path $root 'data'))
$start = [DateTimeOffset]::FromUnixTimeMilliseconds($StartedAt).UtcDateTime
foreach ($item in Get-CimInstance -ClassName Win32_Process -Filter "Name='zotero.exe'") {
    $line = $item.CommandLine
    if (!$line -or $item.CreationDate.ToUniversalTime() -lt $start) { continue }
    if ($line -notmatch '(?:^|\s)--?no-remote(?:\s|$)' -or
        $line -notmatch "(?:^|\s)--?profile\s+\x22?$profile\x22?(?:\s|$)" -or
        $line -notmatch "(?:^|\s)--?dataDir\s+\x22?$data\x22?(?:\s|$)" -or
        $line -notmatch '(?:^|\s)--?start-debugger-server\s+\d+(?:\s|$)') { continue }
    $proc = Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
    if (!$proc -or $proc.ProcessName -ne 'zotero' -or
        [Math]::Abs(($proc.StartTime - $item.CreationDate).TotalMilliseconds) -gt 1) { continue }
    Write-Output "Matched detached test host $($proc.Id)"
    if (!$CheckOnly) {
        Stop-Process -InputObject $proc -Force
        if (!$proc.WaitForExit(45000)) { throw 'Isolated host did not exit.' }
    }
}
