param([string]$ArchiveName = 'sts-cpanel-update-2026-12-10.zip')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$outputDirectory = Join-Path $projectRoot 'artifacts'
[IO.Directory]::CreateDirectory($outputDirectory) | Out-Null
$archivePath = Join-Path $outputDirectory $ArchiveName
$fileStream = [IO.File]::Open($archivePath, [IO.FileMode]::Create)
$archive = New-Object IO.Compression.ZipArchive($fileStream, [IO.Compression.ZipArchiveMode]::Create)
$utf8 = New-Object Text.UTF8Encoding($false)
$manifest = New-Object 'System.Collections.Generic.List[string]'
function Add-ReleaseBytes([string]$entryName, [byte[]]$bytes) {
    $entry = $archive.CreateEntry($entryName, [IO.Compression.CompressionLevel]::Optimal)
    $stream = $entry.Open()
    try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
    $hash = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant() } finally { $hash.Dispose() }
    $manifest.Add("$digest  $entryName")
}
try {
    foreach ($folder in @('src', 'public', 'dist')) {
        foreach ($file in Get-ChildItem -LiteralPath (Join-Path $projectRoot $folder) -Recurse -File) {
            if ($file.Extension -eq '.map') { continue }
            $entryName = $file.FullName.Substring($projectRoot.Length + 1).Replace('\', '/')
            Add-ReleaseBytes $entryName ([IO.File]::ReadAllBytes($file.FullName))
        }
    }
    foreach ($name in @('package-lock.json', 'index.html', 'server.ts', 'tsconfig.json', 'vite.config.ts')) {
        Add-ReleaseBytes $name ([IO.File]::ReadAllBytes((Join-Path $projectRoot $name)))
    }
    $package = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
    $package.scripts = [pscustomobject]@{ build=$package.scripts.build; start=$package.scripts.start }
    Add-ReleaseBytes 'package.json' ($utf8.GetBytes(($package | ConvertTo-Json -Depth 20) + "`n"))
    Add-ReleaseBytes '.npmrc' ($utf8.GetBytes("include=dev`n"))
    Add-ReleaseBytes 'CPANEL-UPDATE.txt' ([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'CPANEL-UPDATE.txt')))
    Add-ReleaseBytes 'SAFARI-ACCESS-FIX.txt' ([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'SAFARI-ACCESS-FIX.txt')))
    Add-ReleaseBytes 'SHA256SUMS.txt' ($utf8.GetBytes(($manifest -join "`n") + "`n"))
} finally { $archive.Dispose(); $fileStream.Dispose() }
$verification = [IO.Compression.ZipFile]::OpenRead($archivePath)
try {
    $names = @($verification.Entries | ForEach-Object { $_.FullName })
    foreach ($required in @('package.json', 'package-lock.json', '.npmrc', 'dist/index.html', 'dist/server.cjs', 'dist/sw.js', 'public/models/face_landmarker.task', 'CPANEL-UPDATE.txt', 'SHA256SUMS.txt')) {
        if ($names -notcontains $required) { throw "Missing archive entry: $required" }
    }
    if ($names | Where-Object { $_ -match '(^|/)(\.env[^/]*|node_modules|sts_db\.json|api)(/|$)|\.map$' }) { throw 'Unexpected sensitive or excluded entry' }
    Write-Output "Verified $($names.Count) archive entries"
} finally { $verification.Dispose() }
$zipHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$archivePath.sha256", "$zipHash  $([IO.Path]::GetFileName($archivePath))`n", $utf8)
Get-Item -LiteralPath $archivePath | Select-Object FullName, Length
