param(
  [string]$ExcelPath = "C:\Users\Marco Di Vece\Desktop\900337-Avanzamento_Portafoglio_Ordini_STANZA_33_DI_DI_VECE_FRANCESCO_FW26.xlsx",
  [string]$ProjectRoot = "C:\Users\Marco Di Vece\Desktop\FlowAgentv1.0\Flowagent-Web V1.0",
  [string]$CompanyName = "Ragno Srl",
  [string]$UserEmail = "divecerappresentanze@gmail.com"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Invoke-PsqlScalar {
  param([string]$Sql)
  $output = & docker compose -f "$ProjectRoot\docker-compose.dev.yml" exec -T db `
    psql -U flowagent -d flowagent -At -F "|" -c $Sql
  if ($LASTEXITCODE -ne 0) {
    throw "Errore eseguendo query SQL."
  }
  $first = $output | Select-Object -First 1
  if ($null -eq $first) { return "" }
  return ([string]$first).Trim()
}

function Invoke-PsqlRows {
  param([string]$Sql)
  $output = & docker compose -f "$ProjectRoot\docker-compose.dev.yml" exec -T db `
    psql -U flowagent -d flowagent -At -F "|" -c $Sql
  if ($LASTEXITCODE -ne 0) {
    throw "Errore eseguendo query SQL."
  }
  return $output
}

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
  $text = [regex]::Replace($text, "[^A-Z0-9]+", " ")
  $text = [regex]::Replace($text, "\s+", " ").Trim()
  return $text
}

function Get-XlsxRows {
  param([string]$Path)

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
  try {
    function Read-EntryText([System.IO.Compression.ZipArchive]$Archive, [string]$Name) {
      $entry = $Archive.GetEntry($Name)
      if (-not $entry) { throw "Entry non trovata: $Name" }
      $sr = New-Object System.IO.StreamReader($entry.Open())
      try { return $sr.ReadToEnd() } finally { $sr.Close() }
    }

    $sharedXml = [xml](Read-EntryText $zip 'xl/sharedStrings.xml')
    $shared = @()
    foreach ($si in $sharedXml.sst.si) {
      if ($si.PSObject.Properties.Name -contains 't' -and $null -ne $si.t) {
        $shared += [string]$si.t
      } elseif ($si.PSObject.Properties.Name -contains 'r' -and $null -ne $si.r) {
        $shared += (($si.r | ForEach-Object { $_.t }) -join '')
      } else {
        $shared += ''
      }
    }

    $sheetXml = [xml](Read-EntryText $zip 'xl/worksheets/sheet1.xml')
    $rows = @()
    $headerMap = @{}
    $sheetRows = @($sheetXml.worksheet.sheetData.row)
    if ($sheetRows.Count -lt 2) { return @() }

    $headerRow = $sheetRows[0]
    foreach ($cell in $headerRow.c) {
      $ref = [string]$cell.r
      $col = ($ref -replace '\d', '')
      $cellType = if ($cell.PSObject.Properties.Name -contains 't') { [string]$cell.t } else { '' }
      $value = if ($cellType -eq 's') { $shared[[int]$cell.v] } else { [string]$cell.v }
      $headerMap[$col] = [string]$value
    }

    foreach ($row in $sheetRows | Select-Object -Skip 1) {
      $obj = [ordered]@{}
      foreach ($cell in $row.c) {
        $ref = [string]$cell.r
        $col = ($ref -replace '\d', '')
        $header = $headerMap[$col]
        if (-not $header) { continue }
        $cellType = if ($cell.PSObject.Properties.Name -contains 't') { [string]$cell.t } else { '' }
        $value = if ($cellType -eq 's') { $shared[[int]$cell.v] } else { [string]$cell.v }
        $obj[$header] = [string]$value
      }
      if ($obj.Count -gt 0) {
        $rows += [pscustomobject]$obj
      }
    }

    return $rows
  }
  finally {
    $zip.Dispose()
  }
}

if (-not (Test-Path -LiteralPath $ExcelPath)) {
  throw "File non trovato: $ExcelPath"
}

$file = Get-Item -LiteralPath $ExcelPath
$season = [regex]::Match($file.BaseName.ToUpperInvariant(), '(FW|SS)\d{2}').Value
if (-not $season) {
  throw "Stagione non trovata nel nome file: $($file.Name)"
}
$orderDate = $file.LastWriteTime.ToString("yyyy-MM-dd")
$sourceLabel = $file.Name

$rows = Get-XlsxRows -Path $ExcelPath
if ($rows.Count -eq 0) {
  throw "Nessuna riga trovata nel file Excel."
}

$userId = Invoke-PsqlScalar "select id from users where email = '$(Escape-Sql $UserEmail)' limit 1;"
if (-not $userId) {
  throw "Utente non trovato: $UserEmail"
}

$companyId = Invoke-PsqlScalar "select id from mandating_companies where user_id = $userId and upper(name) = upper('$(Escape-Sql $CompanyName)') limit 1;"
if (-not $companyId) {
  $companyId = Invoke-PsqlScalar "insert into mandating_companies (user_id, name) values ($userId, '$(Escape-Sql $CompanyName)') returning id;"
}

$seasonId = Invoke-PsqlScalar "select id from seasons where user_id = $userId and code = '$(Escape-Sql $season)' limit 1;"
if (-not $seasonId) {
  [void](Invoke-PsqlScalar "insert into seasons (user_id, code, description) values ($userId, '$(Escape-Sql $season)', null) returning id;")
}

$customerRows = Invoke-PsqlRows "select id, name from customers where user_id = $userId order by id;"
$customerMap = @{}
foreach ($line in $customerRows) {
  if (-not $line) { continue }
  $parts = $line -split '\|', 2
  if ($parts.Count -lt 2) { continue }
  $id = [int]$parts[0]
  $name = $parts[1]
  $key = Normalize-Text $name
  if (-not $customerMap.ContainsKey($key)) {
    $customerMap[$key] = [System.Collections.Generic.List[int]]::new()
  }
  $customerMap[$key].Add($id)
}

$existingRows = Invoke-PsqlRows @"
select customer_id, total::text, coalesce(notes, '')
from orders
where user_id = $userId
  and mandating_company_id = $companyId
  and season = '$(Escape-Sql $season)';
"@
$existingKeys = [System.Collections.Generic.HashSet[string]]::new()
foreach ($line in $existingRows) {
  if (-not $line) { continue }
  $parts = $line -split '\|', 3
  if ($parts.Count -lt 3) { continue }
  [void]$existingKeys.Add(("{0}|{1}|{2}" -f $parts[0], $parts[1], $parts[2]))
}

$created = 0
$matched = 0
$duplicates = 0
$missing = New-Object System.Collections.Generic.List[string]
$sqlStatements = New-Object System.Collections.Generic.List[string]

foreach ($row in $rows) {
  $ragSociale = [string]$row.'Rag. Sociale'
  $customerCode = [string]$row.'Cliente'
  $totalRaw = [string]$row.'Valore Netto Ordine'
  $blockAm = [string]$row.'Blocco Amministrativo'
  $blockCom = [string]$row.'Blocco Commerciale'

  if ([string]::IsNullOrWhiteSpace($ragSociale)) { continue }
  $total = 0.0
  [void][double]::TryParse($totalRaw, [Globalization.NumberStyles]::Any, [Globalization.CultureInfo]::InvariantCulture, [ref]$total)
  if ($total -le 0) { continue }

  $normalizedName = Normalize-Text $ragSociale
  if (-not $customerMap.ContainsKey($normalizedName)) {
    $missing.Add($ragSociale)
    continue
  }

  $customerId = $customerMap[$normalizedName][0]
  $matched += 1
  $notes = "Import Ragno $sourceLabel | Codice cliente: $customerCode"
  if (-not [string]::IsNullOrWhiteSpace($blockAm)) { $notes += " | Blocco amm.: $blockAm" }
  if (-not [string]::IsNullOrWhiteSpace($blockCom)) { $notes += " | Blocco comm.: $blockCom" }
  $totalSql = ([decimal]::Round([decimal]$total, 2)).ToString([Globalization.CultureInfo]::InvariantCulture)
  $duplicateKey = "$customerId|$totalSql|$notes"
  if ($existingKeys.Contains($duplicateKey)) {
    $duplicates += 1
    continue
  }

  $sqlStatements.Add(@"
insert into orders (
  user_id, customer_id, mandating_company_id, order_number, date, total, notes, status, agent_id, season, brand_id, line_id, linea, quantity
) values (
  $userId, $customerId, $companyId, null, '$orderDate', $totalSql, '$(Escape-Sql $notes)', 'CLOSED', null, '$(Escape-Sql $season)', null, null, null, 1
);
"@) | Out-Null
  [void]$existingKeys.Add($duplicateKey)
  $created += 1
}

if ($sqlStatements.Count -gt 0) {
  $sqlBatch = (@(
    "begin;"
    $sqlStatements
    "commit;"
  ) -join "`n")

  & docker compose -f "$ProjectRoot\docker-compose.dev.yml" exec -T db `
    psql -U flowagent -d flowagent -v ON_ERROR_STOP=1 -c $sqlBatch
  if ($LASTEXITCODE -ne 0) {
    throw "Import ordini fallito durante l'esecuzione SQL."
  }
}

Write-Output ""
Write-Output "Import Ragno completato"
Write-Output "Stagione: $season"
Write-Output "Data ordini: $orderDate"
Write-Output "Azienda mandante: $CompanyName (id $companyId)"
Write-Output "Righe file: $($rows.Count)"
Write-Output "Clienti trovati: $matched"
Write-Output "Ordini creati: $created"
Write-Output "Duplicati saltati: $duplicates"
Write-Output "Clienti non trovati: $($missing.Count)"

if ($missing.Count -gt 0) {
  Write-Output ""
  Write-Output "Primi clienti non trovati:"
  $missing | Select-Object -Unique | Select-Object -First 20 | ForEach-Object { Write-Output "- $_" }
}
