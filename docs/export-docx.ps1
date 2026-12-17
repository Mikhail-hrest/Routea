param(
  [string]$DocsPath = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$docsRoot = [System.IO.Path]::GetFullPath($DocsPath)
$sourceNames = @(
  'Пояснительная записка.md',
  'ПМИ.md',
  'Руководство пользователя.md',
  'Руководство администратора.md'
)

function Xml-Escape([string]$Value) {
  return [System.Security.SecurityElement]::Escape($Value)
}

function Clean-InlineMarkdown([string]$Value) {
  $text = $Value -replace '\[([^\]]+)\]\(([^)]+)\)', '$1 — $2'
  $text = $text -replace '\*\*(.*?)\*\*', '$1'
  $text = $text -replace '(?<!\*)\*(.*?)\*(?!\*)', '$1'
  $text = $text -replace '`([^`]+)`', '$1'
  return $text.Trim()
}

function New-Run([string]$Text, [int]$Size = 28, [bool]$Bold = $false, [bool]$Italic = $false, [bool]$Mono = $false) {
  if ([string]::IsNullOrWhiteSpace($Text)) { return '' }
  $font = if ($Mono) { 'Consolas' } else { 'Times New Roman' }
  $props = "<w:rFonts w:ascii=`"$font`" w:hAnsi=`"$font`" w:eastAsia=`"$font`"/>"
  if ($Bold) { $props += '<w:b/>' }
  if ($Italic) { $props += '<w:i/>' }
  $props += "<w:sz w:val=`"$Size`"/><w:szCs w:val=`"$Size`"/>"
  $safe = Xml-Escape $Text
  return "<w:r><w:rPr>$props</w:rPr><w:t xml:space=`"preserve`">$safe</w:t></w:r>"
}

function New-Paragraph([string]$Text, [string]$Kind = 'Body', [bool]$Bold = $false, [bool]$Italic = $false) {
  $clean = Clean-InlineMarkdown $Text
  if ($Kind -eq 'Blank') { return '<w:p/>' }
  if ([string]::IsNullOrWhiteSpace($clean)) { return '<w:p/>' }

  $pPr = ''
  $size = 28
  $runBold = $Bold
  $runItalic = $Italic
  switch ($Kind) {
    'Title' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="240" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 36; $runBold = $true }
    'Subtitle' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:after="180" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 30; $runBold = $true }
    'CoverOrg' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 24 }
    'CoverTitle' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:before="420" w:after="160" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 34; $runBold = $true }
    'CoverProject' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 28; $runBold = $true }
    'CoverMeta' { $pPr = '<w:pPr><w:jc w:val="right"/><w:ind w:right="250"/><w:spacing w:before="160" w:after="80" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 24 }
    'CoverYear' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:before="1700" w:after="0" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 24 }
    'Caption' { $pPr = '<w:pPr><w:jc w:val="center"/><w:keepNext/><w:spacing w:before="100" w:after="100" w:line="300" w:lineRule="auto"/></w:pPr>'; $size = 22; $runItalic = $true }
    'TOCLine' { $pPr = '<w:pPr><w:ind w:left="360"/><w:spacing w:after="60" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 24 }
    'Heading1' { $pPr = '<w:pPr><w:pStyle w:val="Heading1"/><w:jc w:val="center"/><w:keepNext/><w:spacing w:before="360" w:after="220" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 30; $runBold = $true }
    'Heading2' { $pPr = '<w:pPr><w:pStyle w:val="Heading2"/><w:keepNext/><w:spacing w:before="260" w:after="140" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 28; $runBold = $true }
    'Heading3' { $pPr = '<w:pPr><w:pStyle w:val="Heading3"/><w:keepNext/><w:spacing w:before="200" w:after="100" w:line="360" w:lineRule="auto"/></w:pPr>'; $size = 28; $runBold = $true }
    'Bullet' { $pPr = '<w:pPr><w:ind w:left="420" w:hanging="220"/><w:spacing w:after="80" w:line="360" w:lineRule="auto"/></w:pPr>'; $clean = '•  ' + $clean }
    'Code' { $pPr = '<w:pPr><w:ind w:left="360"/><w:spacing w:after="60" w:line="260" w:lineRule="auto"/></w:pPr>'; $size = 18 }
    'Note' { $pPr = '<w:pPr><w:ind w:left="360" w:right="360"/><w:spacing w:before="100" w:after="140" w:line="360" w:lineRule="auto"/></w:pPr>'; $runItalic = $true }
    'Centered' { $pPr = '<w:pPr><w:jc w:val="center"/><w:spacing w:after="140" w:line="360" w:lineRule="auto"/></w:pPr>' }
    default { $pPr = '<w:pPr><w:jc w:val="both"/><w:ind w:firstLine="708"/><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr>' }
  }
  $run = New-Run $clean $size $runBold $runItalic ($Kind -eq 'Code')
  return "<w:p>$pPr$run</w:p>"
}

function New-WordTable([string[]]$Rows) {
  $parsed = @()
  foreach ($line in $Rows) {
    $trimmed = $line.Trim().Trim('|')
    if ($trimmed -match '^\s*:?-{2,}') { continue }
    $cells = @($trimmed -split '\|' | ForEach-Object { (Clean-InlineMarkdown $_).Trim() })
    $parsed += ,$cells
  }
  if ($parsed.Count -eq 0) { return '' }
  $colCount = 1
  foreach ($row in $parsed) { if ($row.Count -gt $colCount) { $colCount = $row.Count } }
  $width = [Math]::Floor(9600 / $colCount)
  $xml = '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="6" w:color="B7C7C2"/><w:left w:val="single" w:sz="6" w:color="B7C7C2"/><w:bottom w:val="single" w:sz="6" w:color="B7C7C2"/><w:right w:val="single" w:sz="6" w:color="B7C7C2"/><w:insideH w:val="single" w:sz="4" w:color="D8DFDC"/><w:insideV w:val="single" w:sz="4" w:color="D8DFDC"/></w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:start w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:end w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'
  for ($i = 0; $i -lt $colCount; $i++) { $xml += "<w:gridCol w:w=`"$width`"/>" }
  $xml += '</w:tblGrid>'
  for ($r = 0; $r -lt $parsed.Count; $r++) {
    $xml += '<w:tr>'
    for ($c = 0; $c -lt $colCount; $c++) {
      $cellText = if ($c -lt $parsed[$r].Count) { $parsed[$r][$c] } else { '' }
      $cellText = Xml-Escape $cellText
      $cellRun = New-Run $cellText 20 ($r -eq 0) $false $false
      $shading = if ($r -eq 0) { '<w:shd w:fill="E8F0ED"/>' } else { '' }
      $xml += "<w:tc><w:tcPr><w:tcW w:w=`"$width`" w:type=`"dxa`"/>$shading</w:tcPr><w:p><w:pPr><w:spacing w:after=`"0`"/></w:pPr>$cellRun</w:p></w:tc>"
    }
    $xml += '</w:tr>'
  }
  return $xml + '</w:tbl><w:p/>'
}

function New-DiagramTable([string[]]$Lines) {
  $labels = @{}
  foreach ($line in $Lines) {
    if ($line -match '^\s*([A-Za-z0-9_]+)\[(.+)\]\s*$') { $labels[$Matches[1]] = $Matches[2] }
    elseif ($line -match '^\s*([A-Za-z0-9_]+)\((.+)\)\s*$') { $labels[$Matches[1]] = $Matches[2] }
  }
  $rows = @()
  foreach ($line in $Lines) {
    if ($line -match '^\s*([A-Za-z0-9_]+)\s+([^:]+?)\s+([A-Za-z0-9_]+)\s*:\s*(.+)$') {
      $a = $Matches[1]; $rel = $Matches[2].Trim(); $b = $Matches[3]; $verb = $Matches[4].Trim()
      $left = if ($labels.ContainsKey($a)) { $labels[$a] } else { $a }
      $right = if ($labels.ContainsKey($b)) { $labels[$b] } else { $b }
      $rows += ,@($left, "$rel ($verb)", $right)
      continue
    }
    if ($line -match '^\s*([A-Za-z0-9_]+)\s*(?:-->|-\.->|==>)\s*(?:\|([^|]+)\|\s*)?([A-Za-z0-9_]+)') {
      $a = $Matches[1]; $condition = $Matches[2]; $b = $Matches[3]
      $left = if ($labels.ContainsKey($a)) { $labels[$a] } else { $a }
      $right = if ($labels.ContainsKey($b)) { $labels[$b] } else { $b }
      $relation = if ([string]::IsNullOrWhiteSpace($condition)) { 'переход' } else { $condition.Trim() }
      $rows += ,@($left, $relation, $right)
    }
  }
  if ($rows.Count -eq 0) {
    return (New-Paragraph 'Схема приведена в исходном документе в виде описания связей.' 'Note')
  }
  $xml = '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="B7C7C2"/><w:left w:val="single" w:sz="4" w:color="B7C7C2"/><w:bottom w:val="single" w:sz="4" w:color="B7C7C2"/><w:right w:val="single" w:sz="4" w:color="B7C7C2"/><w:insideH w:val="single" w:sz="4" w:color="D8DFDC"/><w:insideV w:val="single" w:sz="4" w:color="D8DFDC"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="3600"/><w:gridCol w:w="1800"/><w:gridCol w:w="3600"/></w:tblGrid>'
  $headers = @('Откуда / сущность', 'Связь', 'Куда / сущность')
  $allRows = @($headers) + $rows
  for ($r = 0; $r -lt $allRows.Count; $r++) {
    $xml += '<w:tr>'
    for ($c = 0; $c -lt 3; $c++) {
      $value = Xml-Escape ([string]$allRows[$r][$c])
      $run = New-Run $value 20 ($r -eq 0) $false $false
      $shade = if ($r -eq 0) { '<w:shd w:fill="E8F0ED"/>' } else { '' }
      $gridWidth = @(3600,1800,3600)[$c]
      $xml += "<w:tc><w:tcPr><w:tcW w:w=`"$gridWidth`" w:type=`"dxa`"/>$shade</w:tcPr><w:p><w:pPr><w:spacing w:after=`"0`"/></w:pPr>$run</w:p></w:tc>"
    }
    $xml += '</w:tr>'
  }
  return $xml + '</w:tbl><w:p/>'
}

function Add-ZipText($Archive, [string]$Name, [string]$Text) {
  $entry = $Archive.CreateEntry($Name)
  $stream = $entry.Open()
  try {
    $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($Text)
    $stream.Write($bytes, 0, $bytes.Length)
  } finally { $stream.Dispose() }
}

foreach ($sourceName in $sourceNames) {
  $sourcePath = Join-Path $docsRoot $sourceName
  if (-not (Test-Path -LiteralPath $sourcePath)) { throw "Не найден исходный Markdown: $sourcePath" }
  $lines = [System.IO.File]::ReadAllLines($sourcePath, [System.Text.Encoding]::UTF8)
  $body = [System.Text.StringBuilder]::new()

  $documentTitle = switch ($sourceName) {
    'Пояснительная записка.md' { 'ПОЯСНИТЕЛЬНАЯ ЗАПИСКА' }
    'ПМИ.md' { 'ПРОГРАММА И МЕТОДИКА ИСПЫТАНИЙ' }
    'Руководство пользователя.md' { 'РУКОВОДСТВО ПОЛЬЗОВАТЕЛЯ' }
    default { 'РУКОВОДСТВО АДМИНИСТРАТОРА' }
  }
  [void]$body.Append((New-Paragraph '[Наименование образовательной организации]' 'CoverOrg'))
  [void]$body.Append((New-Paragraph '[Факультет / институт]' 'CoverOrg'))
  [void]$body.Append((New-Paragraph '[Кафедра / образовательная программа]' 'CoverOrg'))
  [void]$body.Append((New-Paragraph ' ' 'Blank'))
  [void]$body.Append((New-Paragraph 'УЧЕБНЫЙ ПРОЕКТ' 'CoverTitle'))
  [void]$body.Append((New-Paragraph 'Веб-приложение Routea' 'CoverProject'))
  [void]$body.Append((New-Paragraph 'для планирования путешествий, маршрутов и бюджета' 'CoverOrg'))
  [void]$body.Append((New-Paragraph $documentTitle 'Subtitle'))
  [void]$body.Append((New-Paragraph ' ' 'Blank'))
  [void]$body.Append((New-Paragraph 'Выполнила: [ФИО студента], группа [номер группы]' 'CoverMeta'))
  [void]$body.Append((New-Paragraph 'Руководитель: [ФИО, должность]' 'CoverMeta'))
  [void]$body.Append((New-Paragraph '[Город] — 2026' 'CoverYear'))
  [void]$body.Append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')

  $isCode = $false
  $diagramMode = $false
  $skipToc = $false
  $lastHeading = ''
  $codeLines = [System.Collections.Generic.List[string]]::new()
  $tableLines = [System.Collections.Generic.List[string]]::new()

  for ($i = 0; $i -lt $lines.Length; $i++) {
    $line = $lines[$i]
    if ($sourceName -eq 'Пояснительная записка.md' -and $i -lt 12 -and $line -notmatch '^## Аннотация') { continue }
    if ($sourceName -ne 'Пояснительная записка.md' -and $i -eq 0 -and $line -match '^#\s+') { continue }
    if ($skipToc) {
      if ($line -match '^## 1\. Введение') { $skipToc = $false }
      else { continue }
    }
    if ($line.TrimStart().StartsWith('```')) {
      if (-not $isCode) {
        $isCode = $true
        $diagramMode = $line -match 'mermaid'
        $codeLines.Clear()
      } else {
        if ($diagramMode) {
          if ($lastHeading) { [void]$body.Append((New-Paragraph ("Схема. " + $lastHeading) 'Caption')) }
          [void]$body.Append((New-DiagramTable $codeLines.ToArray()))
        }
        else { foreach ($codeLine in $codeLines) { [void]$body.Append((New-Paragraph $codeLine 'Code')) } }
        $isCode = $false
        $diagramMode = $false
      }
      continue
    }
    if ($isCode) { $codeLines.Add($line); continue }

    if ($line.Trim().StartsWith('|')) {
      $tableLines.Add($line)
      continue
    } elseif ($tableLines.Count -gt 0) {
      [void]$body.Append((New-WordTable $tableLines.ToArray()))
      $tableLines.Clear()
    }

    if ($line -match '^---+$') { continue }
    if ($sourceName -eq 'Пояснительная записка.md' -and $line -match '^## Содержание') {
      [void]$body.Append((New-Paragraph 'Содержание' 'Heading1'))
      [void]$body.Append((New-Paragraph 'Оглавление обновляется средствами Word. Если номера страниц не отображаются, щёлкните по оглавлению правой кнопкой мыши и выберите «Обновить поле».' 'Note'))
      $tocField = '<w:p><w:fldSimple w:instr="TOC \o &quot;1-2&quot; \h \z \u"><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>Оглавление будет сформировано Word.</w:t></w:r></w:fldSimple></w:p>'
      [void]$body.Append($tocField)
      $skipToc = $true
      continue
    }
    if ($line -match '^###\s+(.+)$') { $lastHeading = $Matches[1]; [void]$body.Append((New-Paragraph $Matches[1] 'Heading3')); continue }
    if ($line -match '^##\s+(.+)$') { $lastHeading = $Matches[1]; [void]$body.Append((New-Paragraph $Matches[1] 'Heading2')); continue }
    if ($line -match '^#\s+(.+)$') {
      $lastHeading = $Matches[1]
      if ($sourceName -ne 'Пояснительная записка.md') { [void]$body.Append((New-Paragraph $Matches[1] 'Heading1')) }
      continue
    }
    if ($line -match '^>\s*(.*)$') { [void]$body.Append((New-Paragraph $Matches[1] 'Note')); continue }
    if ($line -match '^\s*[-*]\s+(.+)$') { [void]$body.Append((New-Paragraph $Matches[1] 'Bullet')); continue }
    if ($line -match '^\s*\d+\.\s+(.+)$') { [void]$body.Append((New-Paragraph $Matches[1] 'Bullet')); continue }
    if ([string]::IsNullOrWhiteSpace($line)) { [void]$body.Append('<w:p/>'); continue }

    $kind = 'Body'
    if ($line -match '^\*\*[^*]+:\*\*') { $kind = 'Centered' }
    [void]$body.Append((New-Paragraph $line $kind))
    if ($sourceName -eq 'Пояснительная записка.md' -and $line -match '\*\*Год:\*\*') {
      [void]$body.Append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    }
  }
  if ($tableLines.Count -gt 0) { [void]$body.Append((New-WordTable $tableLines.ToArray())) }

  $section = '<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:footerReference w:type="first" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr>'
  $document = "<?xml version=`"1.0`" encoding=`"UTF-8`" standalone=`"yes`"?><w:document xmlns:w=`"http://schemas.openxmlformats.org/wordprocessingml/2006/main`" xmlns:r=`"http://schemas.openxmlformats.org/officeDocument/2006/relationships`"><w:body>$($body.ToString())$section</w:body></w:document>"
  $styles = @'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="28"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr></w:style>
</w:styles>
'@
  $footer = @'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>
'@
  $firstFooter = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p/></w:ftr>'
  $contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>'
  $rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  $docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>'
  $settings = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/></w:settings>'

  $outName = [System.IO.Path]::GetFileNameWithoutExtension($sourceName) + '_для_сдачи.docx'
  $outPath = Join-Path $docsRoot $outName
  $fullOutPath = [System.IO.Path]::GetFullPath($outPath)
  if (-not $fullOutPath.StartsWith($docsRoot, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Путь результата вышел за пределы docs.' }
  if (Test-Path -LiteralPath $fullOutPath) { Remove-Item -LiteralPath $fullOutPath -Force }
  $archive = [System.IO.Compression.ZipFile]::Open($fullOutPath, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    Add-ZipText $archive '[Content_Types].xml' $contentTypes
    Add-ZipText $archive '_rels/.rels' $rootRels
    Add-ZipText $archive 'word/document.xml' $document
    Add-ZipText $archive 'word/styles.xml' $styles
    Add-ZipText $archive 'word/footer1.xml' $footer
    Add-ZipText $archive 'word/footer2.xml' $firstFooter
    Add-ZipText $archive 'word/settings.xml' $settings
    Add-ZipText $archive 'word/_rels/document.xml.rels' $docRels
  } finally { $archive.Dispose() }
  Write-Output "Создано: $outName"
}
