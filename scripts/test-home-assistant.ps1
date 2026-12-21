# Run interactively on the Docker host after completing onboarding.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http

function Read-HomeAssistantFrame {
    $buffer = [ArraySegment[byte]]::new([byte[]]::new(8192))
    $size = 0
    do {
        $remaining = [ArraySegment[byte]]::new($buffer.Array, $size, $buffer.Count - $size)
        $frame = $socket.ReceiveAsync($remaining, $deadline.Token).GetAwaiter().GetResult()
        if ($frame.MessageType -ne 'Text') { throw 'Expected a text message.' }
        $size += $frame.Count
        if ($size -eq $buffer.Count -and !$frame.EndOfMessage) { throw 'Message too large.' }
    } until ($frame.EndOfMessage)
    return [Text.Encoding]::UTF8.GetString($buffer.Array, 0, $size) | ConvertFrom-Json
}

function Send-HomeAssistantFrame($Message) {
    $bytes = [Text.Encoding]::UTF8.GetBytes(($Message | ConvertTo-Json -Compress))
    $socket.SendAsync([ArraySegment[byte]]::new($bytes), 'Text', $true, $deadline.Token).GetAwaiter().GetResult() | Out-Null
}

$secret = Read-Host 'Temporary Home Assistant access token' -AsSecureString
$handler = [Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$handler.UseProxy = $false
$client = [Net.Http.HttpClient]::new($handler)
$socket = [Net.WebSockets.ClientWebSocket]::new()
$socket.Options.Proxy = $null
$deadline = [Threading.CancellationTokenSource]::new(15000)
$step = 'token validation'
try {
    $token = [Net.NetworkCredential]::new('', $secret).Password
    if ($token -notmatch '^[A-Za-z0-9_.-]+$') { throw 'Invalid token format.' }
    $client.DefaultRequestHeaders.Authorization = [Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $token)
    $step = 'REST state retrieval for sun.sun'
    $response = $client.GetAsync('http://127.0.0.1:8123/api/states/sun.sun', $deadline.Token).GetAwaiter().GetResult()
    if (!$response.IsSuccessStatusCode) { throw 'Request failed.' }
    $entity = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
    if ($entity.entity_id -ne 'sun.sun' -or $entity.state -isnot [string]) { throw 'Invalid state.' }
    Write-Output 'Authenticated REST state retrieval passed.'

    $step = 'WebSocket authentication'
    $socket.ConnectAsync([uri]'ws://127.0.0.1:8123/api/websocket', $deadline.Token).GetAwaiter().GetResult() | Out-Null
    if ((Read-HomeAssistantFrame).type -ne 'auth_required') { throw 'Unexpected greeting.' }
    Send-HomeAssistantFrame @{ type = 'auth'; access_token = $token }
    if ((Read-HomeAssistantFrame).type -ne 'auth_ok') { throw 'Authentication failed.' }
    $step = 'WebSocket subscription'
    Send-HomeAssistantFrame @{ id = 1; type = 'subscribe_events'; event_type = 'state_changed' }
    $ack = Read-HomeAssistantFrame
    if ($ack.type -ne 'result' -or $ack.id -ne 1 -or $ack.success -ne $true) { throw 'Subscription failed.' }
    Write-Output 'WebSocket authentication and subscription acknowledgement passed.'
}
catch {
    throw "Home Assistant check failed during $step. Check service readiness, permissions and token validity."
}
finally {
    $token = $null
    $secret.Dispose()
    $socket.Dispose()
    $client.Dispose()
    $deadline.Dispose()
}
