# Deploy Gild to a Gno.land network under your address namespace (Windows).
#
# Custom namespaces (gno.land/r/<name>) are not open yet, so the source path
# gno.land/{p,r}/thesithunyein/... is rewritten to gno.land/{p,r}/<Addr>/...
#
# Usage (from the gno folder):
#   powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Key gild -Addr g1...
#   ... -Only board,directory   (deploy some parts: rep, gild, builders, profiles, board, directory, board2, grants, directory3)
#   board = gild/v1 (gated tasks and direct offers), directory = builders/v2
#   board2 = gild/v2 (disputes, arbiters and the verified record)
#   grants = grants/v0 (builder grants gated on the Gild record)
#   directory3 = builders/v3 (profiles reading work from every board via gild/v2)
#
# gnokey.exe must be on PATH or in this folder.
param(
    [Parameter(Mandatory = $true)][string]$Key,
    [Parameter(Mandatory = $true)][string]$Addr,
    [string]$ChainId = "onyx-1",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$GasWanted = "50000000",
    [string]$GasFee = "1000000ugnot",
    [string]$MaxDeposit = "100000000ugnot",
    [string[]]$Only = @("rep", "gild", "builders", "profiles", "board", "directory", "board2", "grants", "directory3"),
    [switch]$DryRun
)
$ErrorActionPreference = "Stop"

if ($Addr -notmatch '^g1[0-9a-z]{38}$') { throw "Addr does not look like a g1 address: $Addr" }

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$gnokey = Join-Path $here "gnokey.exe"
if (-not (Test-Path $gnokey)) { $gnokey = "gnokey" }

$build = Join-Path ([IO.Path]::GetTempPath()) ("gild-" + [guid]::NewGuid().ToString("N"))
try {
    foreach ($kind in "p", "r") {
        $dst = Join-Path $build "$kind\$Addr"
        New-Item -ItemType Directory -Force -Path $dst | Out-Null
        Copy-Item -Recurse -Path (Join-Path $here "$kind\thesithunyein\*") -Destination $dst
    }
    # Rewrite the namespace; leave tests out of the upload.
    Get-ChildItem -Path $build -Recurse -Include *.gno, *.toml | ForEach-Object {
        $text = [IO.File]::ReadAllText($_.FullName)
        $text = $text.Replace("gno.land/p/thesithunyein/", "gno.land/p/$Addr/").Replace("gno.land/r/thesithunyein/", "gno.land/r/$Addr/")
        [IO.File]::WriteAllText($_.FullName, $text, (New-Object System.Text.UTF8Encoding($false)))
    }
    Get-ChildItem -Path $build -Recurse -Filter *_test.gno | Remove-Item -Force

    function Deploy([string]$PkgPath, [string]$Dir) {
        $cmd = @("maketx", "addpkg", "-pkgpath", $PkgPath, "-pkgdir", $Dir,
            "-gas-fee", $GasFee, "-gas-wanted", $GasWanted, "-max-deposit", $MaxDeposit,
            "-broadcast", "-chainid", $ChainId, "-remote", $Remote, $Key)
        Write-Host "+ $gnokey $($cmd -join ' ')"
        if (-not $DryRun) {
            & $gnokey @cmd
            if ($LASTEXITCODE -ne 0) { throw "gnokey failed for $PkgPath" }
        }
    }

    # In import order: gild imports rep, builders imports gild.
    if ($Only -contains "rep") { Deploy "gno.land/p/$Addr/rep/v0" (Join-Path $build "p\$Addr\rep\v0") }
    if ($Only -contains "gild") { Deploy "gno.land/r/$Addr/gild/v0" (Join-Path $build "r\$Addr\gild\v0") }
    if ($Only -contains "builders") { Deploy "gno.land/r/$Addr/builders/v0" (Join-Path $build "r\$Addr\builders\v0") }
    if ($Only -contains "profiles") { Deploy "gno.land/r/$Addr/builders/v1" (Join-Path $build "r\$Addr\builders\v1") }
    # gild/v1 imports gild/v0; builders/v2 imports gild/v1.
    if ($Only -contains "board") { Deploy "gno.land/r/$Addr/gild/v1" (Join-Path $build "r\$Addr\gild\v1") }
    if ($Only -contains "directory") { Deploy "gno.land/r/$Addr/builders/v2" (Join-Path $build "r\$Addr\builders\v2") }
    # gild/v2 imports gild/v1.
    if ($Only -contains "board2") { Deploy "gno.land/r/$Addr/gild/v2" (Join-Path $build "r\$Addr\gild\v2") }
    # grants/v0 imports gild/v2.
    if ($Only -contains "grants") { Deploy "gno.land/r/$Addr/grants/v0" (Join-Path $build "r\$Addr\grants\v0") }
    # builders/v3 imports gild/v2.
    if ($Only -contains "directory3") { Deploy "gno.land/r/$Addr/builders/v3" (Join-Path $build "r\$Addr\builders\v3") }

    Write-Host ""
    Write-Host "Done."
    if ($ChainId -eq "onyx-1") {
        Write-Host "Gild:     https://onyx.testnets.gno.land/r/$Addr/gild/v0"
        Write-Host "Builders: https://onyx.testnets.gno.land/r/$Addr/builders/v0"
        Write-Host "Profiles: https://onyx.testnets.gno.land/r/$Addr/builders/v1"
        Write-Host "Board v1: https://onyx.testnets.gno.land/r/$Addr/gild/v1"
        Write-Host "Builders v2: https://onyx.testnets.gno.land/r/$Addr/builders/v2"
        Write-Host "Board v2: https://onyx.testnets.gno.land/r/$Addr/gild/v2"
        Write-Host "Grants:   https://onyx.testnets.gno.land/r/$Addr/grants/v0"
        Write-Host "Builders v3: https://onyx.testnets.gno.land/r/$Addr/builders/v3"
    }
}
finally {
    if (Test-Path $build) { Remove-Item -Recurse -Force $build }
}
