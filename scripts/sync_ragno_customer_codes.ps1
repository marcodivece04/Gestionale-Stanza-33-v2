param(
  [string]$ExcelPath = "C:\Users\Marco Di Vece\Desktop\900337-Avanzamento_Portafoglio_Ordini_STANZA_33_DI_DI_VECE_FRANCESCO_FW26.xlsx",
  [string]$ProjectRoot = "C:\Users\Marco Di Vece\Desktop\FlowAgentv1.0\Flowagent-Web V1.0",
  [int]$UserId = 7
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Escape-Sql {
  param([string]$Value)
  if ([string]::IsNullOrEmpty($Value)) { return "" }
  return $Value.Replace("'", "''")
}

function Normalize-Text {
  param([string]$Value)
  $text = [string]$Value
  $text = $text.Trim().ToUpperInvariant()
  $text = [regex]::Replace($text, "^\([^)]*\)\s*-\s*", "")
  $normalized = $text.Normalize([Text.NormalizationForm]::FormD)
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $normalized.ToCharArray()) {
    $unicode = [Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch)
    if ($unicode -ne [Globalization.UnicodeCategory]::NonSpacingMark) {
      [void]$sb.Append($ch)
    }
  }
  $text = $sb.ToString().Normalize([Text.NormalizationForm]::FormC)
  $text = $text -replace '["'']', ' '
  $text = $text -replace '&', ' '
  $text = $text -replace '[^A-Z0-9]+', ' '
  $text = [regex]::Replace($text, '\b(SRL|S R L|SRLS|SAS|SNC|SPA|S P A|S A S|S N C|COOP|SOCIETA|COOPERATIVA|UNIPERSONALE|DI|E|C)\b', ' ')
  $text = [regex]::Replace($text, '\b(BOUTIQUE|MERCERIA|STORE|SHOP|ABBIGLIAMENTO|MODA)\b', ' ')
  $text = [regex]::Replace($text, '\s+', ' ').Trim()
  return $text
}

function Compact-Text {
  param([string]$Value)
  return (Normalize-Text $Value) -replace '\s+', ''
}

function Read-XlsxRows {
  param([string]$Path)

  $fs = New-Object System.IO.FileStream($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  $mem = New-Object System.IO.MemoryStream
  $fs.CopyTo($mem)
  $fs.Close()
  $mem.Position = 0

  Add-Type -AssemblyName System.IO.Compression
  $zip = New-Object System.IO.Compression.ZipArchive($mem, [System.IO.Compression.ZipArchiveMode]::Read, $false)
  try {
    function Read-EntryText {
      param($Archive, [string]$Name)
      $entry = $Archive.GetEntry($Name)
      if (-not $entry) { throw "Entry non trovata: $Name" }
      $sr = New-Object System.IO.StreamReader($entry.Open())
      try { return $sr.ReadToEnd() } finally { $sr.Close() }
    }

    $sharedXml = [xml](Read-EntryText $zip 'xl/sharedStrings.xml')
    $shared = @()
    foreach ($si in $sharedXml.sst.si) {
      if ($si.t) { $shared += [string]$si.t }
      elseif ($si.r) { $shared += (($si.r | ForEach-Object { $_.t }) -join '') }
      else { $shared += '' }
    }

    $sheetXml = [xml](Read-EntryText $zip 'xl/worksheets/sheet1.xml')
    $rows = @($sheetXml.worksheet.sheetData.row)
    $headers = @{}
    foreach ($cell in $rows[0].c) {
      $col = ([string]$cell.r -replace '\d', '')
      $value = if ([string]$cell.t -eq 's') { $shared[[int]$cell.v] } else { [string]$cell.v }
      $headers[$col] = [string]$value
    }

    $out = @()
    foreach ($row in $rows | Select-Object -Skip 1) {
      $obj = @{}
      foreach ($cell in $row.c) {
        $col = ([string]$cell.r -replace '\d', '')
        $header = $headers[$col]
        if (-not $header) { continue }
        $value = if ([string]$cell.t -eq 's') { $shared[[int]$cell.v] } else { [string]$cell.v }
        $obj[$header] = [string]$value
      }
      if ($obj.Count -gt 0) {
        $out += [pscustomobject]$obj
      }
    }
    return $out
  }
  finally {
    $zip.Dispose()
    $mem.Dispose()
  }
}

if (-not (Test-Path -LiteralPath $ExcelPath)) {
  throw "File non trovato: $ExcelPath"
}

$rows = Read-XlsxRows -Path $ExcelPath
$customerRows = & docker compose -f "$ProjectRoot\docker-compose.dev.yml" exec -T db `
  psql -U flowagent -d flowagent -At -F "|" -c "select id, name, coalesce(customer_code,'') from customers where user_id = $UserId order by id;"
if ($LASTEXITCODE -ne 0) {
  throw "Errore leggendo i clienti dal database."
}

$customers = @()
foreach ($line in $customerRows) {
  if (-not $line) { continue }
  $parts = $line -split '\|', 3
  if ($parts.Count -lt 3) { continue }
  $customers += [pscustomobject]@{
    id = [int]$parts[0]
    name = $parts[1]
    customer_code = $parts[2]
  }
}

$updates = New-Object System.Collections.Generic.List[string]
$matched = 0
$updated = 0
$unmatched = New-Object System.Collections.Generic.HashSet[string]
$touched = New-Object System.Collections.Generic.HashSet[int]

foreach ($row in $rows) {
  $code = [string]$row.'Cliente'
  $name = [string]$row.'Rag. Sociale'
  if (-not $code.Trim() -or -not $name.Trim()) { continue }

  $exact = @($customers | Where-Object { (Normalize-Text $_.name) -eq (Normalize-Text $name) })
  $compact = @($customers | Where-Object { (Compact-Text $_.name) -eq (Compact-Text $name) })
  $candidate = $null
  if ($exact.Count -eq 1) {
    $candidate = $exact[0]
  } elseif ($compact.Count -eq 1) {
    $candidate = $compact[0]
  }

  if ($null -eq $candidate) {
    [void]$unmatched.Add($name)
    continue
  }

  $matched += 1

  $conflicts = @($customers | Where-Object {
    $_.id -ne $candidate.id -and [string]$_.customer_code -eq $code
  })
  foreach ($conflict in $conflicts) {
    if (-not $touched.Contains($conflict.id)) {
      $updates.Add("UPDATE customers SET customer_code = NULL WHERE id = $($conflict.id) AND user_id = $UserId;") | Out-Null
      [void]$touched.Add($conflict.id)
    }
  }

  if ($candidate.customer_code -ne $code -and -not $touched.Contains($candidate.id)) {
    $updates.Add("UPDATE customers SET customer_code = '$(Escape-Sql $code)' WHERE id = $($candidate.id) AND user_id = $UserId;") | Out-Null
    [void]$touched.Add($candidate.id)
    $updated += 1
  }
}

if ($updates.Count -gt 0) {
  $sqlText = (@("BEGIN;") + $updates + @("COMMIT;")) -join "`n"
  & docker compose -f "$ProjectRoot\docker-compose.dev.yml" exec -T db `
    psql -U flowagent -d flowagent -v ON_ERROR_STOP=1 -c $sqlText | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "Errore durante l'aggiornamento dei codici cliente."
  }
}

Write-Output "Codici Ragno sincronizzati"
Write-Output "Clienti matchati: $matched"
Write-Output "Clienti aggiornati: $updated"
Write-Output "Clienti non allineati: $($unmatched.Count)"
if ($unmatched.Count -gt 0) {
  Write-Output "Elenco non allineati:"
  $unmatched | Sort-Object | ForEach-Object { Write-Output "- $_" }
}
