$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
$outputDir = Join-Path $projectRoot 'release/windows-setup'
$setupName = "Power System-Setup-v$version.exe"
$setupPath = Join-Path $outputDir $setupName
$blockmapPath = "$setupPath.blockmap"
$manifestPath = Join-Path $outputDir 'latest.yml'
$githubSetupName = $setupName.Replace(' ', '-')
$githubBlockmapName = "$githubSetupName.blockmap"

foreach ($file in @($setupPath, $blockmapPath, $manifestPath)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing release asset: $file" }
}
$manifest = Get-Content -LiteralPath $manifestPath -Raw
if ($manifest -notmatch [regex]::Escape("version: $version") -or $manifest -notmatch [regex]::Escape("url: $githubSetupName")) {
  throw 'latest.yml does not match the version and GitHub-safe Setup name'
}

$stagingDir = Join-Path $projectRoot 'release/github-assets'
New-Item -ItemType Directory -Force -Path $stagingDir | Out-Null
$githubSetupPath = Join-Path $stagingDir $githubSetupName
$githubBlockmapPath = Join-Path $stagingDir $githubBlockmapName
$githubManifestPath = Join-Path $stagingDir 'latest.yml'
Copy-Item -LiteralPath $setupPath -Destination $githubSetupPath -Force
Copy-Item -LiteralPath $blockmapPath -Destination $githubBlockmapPath -Force
Copy-Item -LiteralPath $manifestPath -Destination $githubManifestPath -Force

@($githubSetupPath, $githubBlockmapPath, $githubManifestPath)
