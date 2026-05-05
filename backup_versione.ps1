param(
  [Parameter(Mandatory=$true)]
  [string]$VersionTag
)

$root = "C:\Users\Marco Di Vece\Desktop\FlowAgentv1.0\Flowagent-Web V1.0"
$backupRoot = Join-Path $root "backup versioni"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$safeTag = $VersionTag -replace "[^a-zA-Z0-9._-]", "_"
$dest = Join-Path $backupRoot ("{0}-{1}" -f $safeTag, $timestamp)

New-Item -ItemType Directory -Force $dest | Out-Null

$exclude = @("node_modules", "dist", ".git", "backup versioni")
Get-ChildItem -Path $root -Force | Where-Object { $exclude -notcontains $_.Name } | ForEach-Object {
  Copy-Item -Recurse -Force $_.FullName $dest
}

Write-Host "Backup creato in: $dest"
