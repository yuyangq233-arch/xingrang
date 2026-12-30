#requires -Version 7.0
# Build a portable offline distribution. Explicit patterns keep local test
# downloads, installed packages and any personal worlds out of the archive.
[CmdletBinding()]
param([switch]$Verify)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$target = Join-Path $root '星壤-离线包.zip'
$names = @(
    '星壤.html', '启动星壤.cmd', '先读我.txt', 'THIRD_PARTY.txt', 'README.md',
    '示例星球/01 风过苍屿.xingrang', '示例星球/02 陨落内海.xingrang', '示例星球/03 双月列岛.xingrang',
    'docs/星壤演示.mp4', 'docs/星壤.jpg', 'docs/模型说明.md', 'docs/风雨剖面.jpg', 'docs/探针.jpg',
    'docs/01 风过苍屿.jpg', 'docs/02 陨落内海.jpg', 'docs/03 双月列岛.jpg',
    'package.json', 'package-lock.json', '.prettierrc', '.gitignore',
    'src/template.html', 'src/covers.json', 'scripts/pack.ps1'
)
foreach ($pattern in 'src/*.css','src/*.js','src/glsl/*.glsl','scripts/*.mjs','tests/*.test.mjs') {
    $items = Get-ChildItem -Path (Join-Path $root $pattern) -File | Sort-Object Name
    foreach ($item in $items) {
        $names += [IO.Path]::GetRelativePath($root, $item.FullName).Replace('\','/')
    }
}
foreach ($name in $names) {
    $file = Get-Item -LiteralPath (Join-Path $root $name) -Force
    if ($file.LinkType -or $file.Length -eq 0) { throw "Unexpected source file $name" }
}
$stream = [IO.File]::Open($target, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $true, [Text.Encoding]::UTF8)
    try {
        foreach ($name in $names) {
            $level = [IO.Compression.CompressionLevel]::Optimal
            if ($name -match '\.(mp4|jpg)$') { $level = [IO.Compression.CompressionLevel]::NoCompression }
            $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $root $name), ('星壤/' + $name), $level)
        }
    } finally { $zip.Dispose() }
} finally { $stream.Dispose() }
Write-Output "Created $target ($($names.Count) files, $((Get-Item -LiteralPath $target).Length) bytes)"
if ($Verify) {
    $unpacked = Join-Path $root ('.qa/离线验证 ' + [guid]::NewGuid().ToString('N').Substring(0, 10))
    [IO.Compression.ZipFile]::ExtractToDirectory($target, $unpacked)
    $unpackedRoot = Join-Path $unpacked '星壤'
    foreach ($name in $names) {
        $original = Get-FileHash -LiteralPath (Join-Path $root $name)
        $copy = Get-FileHash -LiteralPath (Join-Path $unpackedRoot $name)
        if ($copy.Hash -ne $original.Hash) { throw "Content mismatch $name" }
    }
    Write-Output "Every extracted file matched its source in $unpackedRoot"
    & node (Join-Path $PSScriptRoot 'verify-portable.mjs') $unpackedRoot
    if ($LASTEXITCODE) { throw 'Offline smoke test failed' }
}
