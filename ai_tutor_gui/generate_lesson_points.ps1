param(
  [Parameter(Position = 0)]
  [string]$RunDir,
  [int]$Count = 0,
  [int]$Limit = -1,
  [switch]$Overwrite
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

if ([string]::IsNullOrWhiteSpace($RunDir)) {
  Write-Host "Paste the full run folder path."
  Write-Host "Example:"
  Write-Host "$scriptDir\full_pdf_analysis_outputs\51MG023307..."
  $RunDir = Read-Host "Run folder"
}

$RunDir = $RunDir.Trim().Trim('"')
if ([string]::IsNullOrWhiteSpace($RunDir)) {
  Write-Host "No run folder provided."
  Read-Host "Press Enter to close"
  exit 1
}

if ($Count -le 0) {
  $countText = Read-Host "Lesson points per chapter [default 6]"
  if ([string]::IsNullOrWhiteSpace($countText)) {
    $Count = 6
  } else {
    $Count = [int]$countText
  }
}

if ($Limit -lt 0) {
  $limitText = Read-Host "Only process first N chapters [blank = all]"
  if ([string]::IsNullOrWhiteSpace($limitText)) {
    $Limit = 0
  } else {
    $Limit = [int]$limitText
  }
}

$argsList = @(
  (Join-Path $scriptDir "generate_lesson_points.py"),
  $RunDir,
  "--count", "$Count",
  "--sleep", "0"
)

if ($Limit -gt 0) {
  $argsList += @("--limit", "$Limit")
}

if ($Overwrite) {
  $argsList += "--overwrite"
}

Write-Host ""
Write-Host "Generating local lesson points..."
python @argsList
$exitCode = $LASTEXITCODE

Write-Host ""
if ($exitCode -eq 0) {
  Write-Host "Done. Upload smart_book_package\smart_book_package.json in Manus."
} else {
  Write-Host "Failed. Exit code: $exitCode"
}

Read-Host "Press Enter to close"
exit $exitCode
