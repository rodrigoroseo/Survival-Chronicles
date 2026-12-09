$ErrorActionPreference = 'Stop'
$url = 'http://localhost:5173'
$projectDir = $PSScriptRoot

function Get-ServerState {
    $response = & "$env:SystemRoot\System32\curl.exe" --silent --noproxy '*' --max-time 2 `
        --write-out "`n%{http_code}" 'http://127.0.0.1:5173/'
    if ($LASTEXITCODE -ne 0) { return 'pending' }
    if ($response[-1] -eq '200' -and ($response -match '<title>Survival Chronicles</title>') -and ($response -match '/@vite/client')) {
        return 'ready'
    }
    return 'occupied'
}

try {
    $state = Get-ServerState
    if ($state -eq 'ready') {
        Start-Process $url
        exit 0
    }
    if ($state -eq 'occupied') { throw 'A porta 5173 esta ocupada por outro servidor.' }

    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $node -or -not $npm) { throw 'Instale o Node.js com npm para iniciar o jogo.' }

    $nodeVersion = & $node.Source --version
    if ($nodeVersion -notmatch '^v(\d+\.\d+\.\d+)') { throw 'Nao foi possivel verificar a versao do Node.js.' }
    $version = [version]$Matches[1]
    if (($version.Major -ne 20 -or $version -lt [version]'20.19.0') -and $version -lt [version]'22.12.0') {
        throw 'Use Node.js 20.19 ou superior na linha 20, ou Node.js 22.12 ou superior.'
    }

    Set-Location -LiteralPath $projectDir
    $missing = 'vite', 'express', 'ws' | Where-Object {
        -not (Test-Path -LiteralPath (Join-Path $projectDir "node_modules\$_\package.json"))
    }
    if ($missing) {
        Write-Host 'Instalando as dependencias do Survival Chronicles...'
        & $npm.Source install --include=dev
        if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel instalar as dependencias. Confira a conexao e tente novamente.' }
    }

    $logDir = (New-Item -ItemType Directory -Force (Join-Path $env:TEMP 'SurvivalChronicles')).FullName
    $stdout = Join-Path $logDir "dev-$PID.log"
    $stderr = Join-Path $logDir "dev-$PID-errors.log"
    $env:PORT = '5173'
    $env:HOST = '0.0.0.0'
    $server = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c call npm.cmd run dev' `
        -WorkingDirectory $projectDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr

    $deadline = (Get-Date).AddSeconds(25)
    do {
        $state = Get-ServerState
        if ($state -eq 'ready') {
            Start-Process $url
            exit 0
        }
        if ($server.HasExited -or $state -eq 'occupied') { break }
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $deadline)

    if (-not $server.HasExited) { & taskkill.exe /PID $server.Id /T /F 2>$null | Out-Null }
    if ($state -eq 'occupied') { throw 'A porta 5173 esta ocupada por outro servidor.' }
    Get-Content -LiteralPath $stderr -Tail 10
    throw "Nao foi possivel iniciar o servidor. Logs em $logDir."
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
