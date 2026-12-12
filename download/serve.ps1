# Ouroboros: a tiny local web server for the downloaded copy, so nothing has to be installed.
# Started by "Start Ouroboros.cmd". It serves the "app" folder beside this file at http://localhost:5174/
# (this computer only) and opens it in Chrome or Edge. Close the window to stop it.
# Works with the Windows PowerShell 5.1 that comes with Windows 10 and 11 (ASCII only, no PS7 syntax).
param(
    [int]$Port = 5174,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app'))
if (-not (Test-Path (Join-Path $root 'index.html'))) {
    Write-Host "Can't find the app folder next to this script: $root" -ForegroundColor Red
    Write-Host 'Unzip the whole Ouroboros folder first, then start it from there.'
    exit 1
}

$types = @{
    '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.map' = 'application/json; charset=utf-8'
    '.txt' = 'text/plain; charset=utf-8'; '.md' = 'text/plain; charset=utf-8'; '.svg' = 'image/svg+xml'
    '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'; '.webp' = 'image/webp'
    '.ico' = 'image/x-icon'; '.mp4' = 'video/mp4'; '.webm' = 'video/webm'; '.mp3' = 'audio/mpeg'; '.wav' = 'audio/wav'
    '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.otf' = 'font/otf'; '.wasm' = 'application/wasm'
}

function Open-Ouroboros([string]$url) {
    if ($NoBrowser) { return }
    # Ouroboros needs Chrome or Edge. Try those first, then the default browser.
    foreach ($b in @('chrome', 'msedge')) {
        try { Start-Process $b $url; return } catch { }
    }
    Start-Process $url
}

# Already running (started twice)? Then just open it: same address, so the same saved settings.
function Test-Running([int]$p) {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://localhost:$p/ouroboros-version.txt"
        return ($r.Content -match 'Ouroboros')
    } catch { return $false }
}

$listener = $null
$url = $null
for ($p = $Port; $p -lt $Port + 10; $p++) {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$p/")
    try {
        $l.Start()
        $listener = $l
        $url = "http://localhost:$p/"
        break
    } catch {
        try { $l.Close() } catch { }
        if (Test-Running $p) {
            Write-Host "Ouroboros is already running at http://localhost:$p/ - opening it."
            Open-Ouroboros "http://localhost:$p/"
            exit 0
        }
    }
}
if (-not $listener) {
    Write-Host "Couldn't start the local server (ports $Port to $($Port + 9) are all busy)." -ForegroundColor Red
    exit 1
}

Write-Host ''
Write-Host "  Ouroboros is running at $url" -ForegroundColor Magenta
Write-Host '  Keep this window open while you use it. Close it (or press Ctrl+C) to stop.'
if ($url -ne "http://localhost:$Port/") {
    Write-Host "  Port $Port was busy, so this is a different address: settings saved at the usual one won't show here." -ForegroundColor Yellow
}
Write-Host ''
Open-Ouroboros $url

function Send-Bytes($res, [int]$status, [string]$type, [byte[]]$bytes, [bool]$head) {
    $res.StatusCode = $status
    $res.ContentType = $type
    $res.Headers['Cache-Control'] = 'no-cache'
    $res.Headers['X-Content-Type-Options'] = 'nosniff'
    $res.ContentLength64 = $bytes.Length
    if (-not $head) { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
$sep = [string][IO.Path]::DirectorySeparatorChar
try {
    while ($listener.IsListening) {
        # Wait in short steps so Ctrl+C can stop the loop.
        $task = $listener.GetContextAsync()
        while (-not $task.AsyncWaitHandle.WaitOne(250)) { }
        $ctx = $task.GetAwaiter().GetResult()
        $req = $ctx.Request
        $res = $ctx.Response
        try {
            $head = ($req.HttpMethod -eq 'HEAD')
            if (-not $head -and $req.HttpMethod -ne 'GET') {
                Send-Bytes $res 405 'text/plain; charset=utf-8' $utf8.GetBytes('method not allowed') $false
                continue
            }
            $rel = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/').Replace('/', $sep)
            $full = [IO.Path]::GetFullPath((Join-Path $root $rel))
            # Never serve anything outside the app folder.
            if ($full -ne $root -and -not $full.StartsWith($root + $sep, [StringComparison]::OrdinalIgnoreCase)) {
                Send-Bytes $res 403 'text/plain; charset=utf-8' $utf8.GetBytes('forbidden') $head
                continue
            }
            if (Test-Path -LiteralPath $full -PathType Container) { $full = Join-Path $full 'index.html' }
            if (Test-Path -LiteralPath $full -PathType Leaf) {
                $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
                $type = $types[$ext]
                if (-not $type) { $type = 'application/octet-stream' }
                Send-Bytes $res 200 $type ([IO.File]::ReadAllBytes($full)) $head
            } else {
                Send-Bytes $res 404 'text/plain; charset=utf-8' $utf8.GetBytes('not found') $head
            }
        } catch {
            # A browser that closes a connection early isn't a problem; keep serving.
        } finally {
            try { $res.Close() } catch { }
        }
    }
} finally {
    $listener.Close()
}
