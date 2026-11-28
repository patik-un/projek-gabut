$ErrorActionPreference = 'Stop'
$binary = Join-Path $PSScriptRoot '..\src-tauri\backend-bin\event-booth-backend.exe'
$data = Join-Path ([System.IO.Path]::GetTempPath()) ('event-booth-smoke-' + [guid]::NewGuid())
$env:EVENT_BOOTH_BACKEND_DATA_DIR = $data
$env:EVENT_BOOTH_API_TOKEN = [guid]::NewGuid().ToString('N')
$env:EVENT_BOOTH_BACKEND_PORT = '18080'
$process = $null
$bridge = Join-Path $PSScriptRoot '..\src-tauri\camera-bridges\fcsdk\event-booth-fcsdk-bridge.exe'
if ($env:EVENT_BOOTH_VERIFY_INSTALLED_BRIDGE -eq 'true') {
    $product = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' |
        Where-Object DisplayName -EQ 'Event Booth Studio' | Select-Object -First 1
    if (!$product.InstallLocation) { throw 'Installed Event Booth Studio directory not found' }
    $bridge = Join-Path $product.InstallLocation.Trim('"') 'camera-bridges\fcsdk\event-booth-fcsdk-bridge.exe'
}
if (Test-Path -LiteralPath $bridge) {
    $env:EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE = (Resolve-Path -LiteralPath $bridge).Path
    $reply = '{"command":"smoke-test"}' | & $env:EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE --server | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $reply.success -ne $false -or $reply.message -notmatch 'FC\.SDK') {
        throw 'Packaged FC.SDK bridge did not respond over its JSON protocol'
    }
} elseif ($env:EVENT_BOOTH_FCSDK_PUBLISH_DIR) {
    throw 'FC.SDK was built but missing from the Tauri bundle resources'
}
try {
    New-Item -ItemType Directory -Path $data | Out-Null
    $process = Start-Process -FilePath $binary -PassThru -RedirectStandardOutput (Join-Path $data 'stdout.log') -RedirectStandardError (Join-Path $data 'stderr.log')
    $ready = $false
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        if ($process.HasExited) { throw 'Packaged backend exited before becoming ready' }
        try {
            $response = Invoke-RestMethod 'http://127.0.0.1:18080/' -TimeoutSec 2
            if ($response.status -eq 'running') { $ready = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $ready) { throw 'Packaged backend health check timed out' }
    $headers = @{ 'x-event-booth-token' = $env:EVENT_BOOTH_API_TOKEN }
    $providers = Invoke-RestMethod 'http://127.0.0.1:18080/camera/providers' -Headers $headers -TimeoutSec 10
    if ($providers.selected -ne 'webcam') { throw 'Packaged backend default provider is invalid' }
    if ($env:EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE) {
        $fc = $providers.providers | Where-Object id -EQ 'canon_fcsdk'
        if (!$fc.available -or !$fc.persistent) { throw 'Packaged backend did not register FC.SDK' }
        Write-Host 'Packaged FC.SDK bridge launches and is selectable.'
    }
    $printers = Invoke-RestMethod 'http://127.0.0.1:18080/printers' -Headers $headers -TimeoutSec 20
    if (-not $printers.success) { throw 'Packaged Windows printer runtime is unavailable' }
    Write-Host 'Packaged Windows printer runtime and discovery passed (no print job submitted).'
    Write-Host 'Packaged Windows backend smoke test passed.'
} finally {
    if ($process -and -not $process.HasExited) {
        & taskkill /F /T /PID $process.Id | Out-Null
    }
    if (Test-Path $data) {
        Get-Content (Join-Path $data 'stderr.log') -ErrorAction SilentlyContinue
        Remove-Item -Recurse -Force $data
    }
    Remove-Item Env:EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE -ErrorAction SilentlyContinue
    Remove-Item Env:EVENT_BOOTH_BACKEND_DATA_DIR -ErrorAction SilentlyContinue
    Remove-Item Env:EVENT_BOOTH_API_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:EVENT_BOOTH_BACKEND_PORT -ErrorAction SilentlyContinue
}
