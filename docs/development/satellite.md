# Interactive workstation satellite

For Home Assistant authentication, start with [browser sign-in](#browser-sign-in) or [Docker terminal](#docker-terminal). The earlier workstation, code pairing and registry instructions apply to standalone mode only.

For a single Docker API follow the [integrated setup](../deployment/README.md#integrated-household-api). With `private/compose-haos.env` present, the terminal uses the loopback web proxy and its original satellite key. Do not start a separate host API in this mode. The sections below describe provisioning and the legacy split deployment.

Run from the repository root. No browser or microphone is required. The host API runs on loopback port 3100. Its credentials and grants are independent of Compose. Keep the ignored `private/` directory accessible only to the operator. Keep secrets out of terminal arguments and source control.

## First setup

```powershell
pnpm nx build assistant-api
pnpm satellite:host init
```

Initialization creates the host workstation key, its hash registry and a separate reader key under `private/satellite/`. Repeating it preserves revocation and existing grants. Home access starts disabled. For local general chat set `OLLAMA_CHAT_MODEL` in `private/satellite.env` to an installed model available to the host. `OLLAMA_BASE_URL` defaults to `http://127.0.0.1:11434`. The isolated Compose model may be unreachable from the host. Lighting works independently of Ollama.

## Enable an approved light

Follow the [restricted MCP setup](mcp.md#10-prepare-for-home-assistant). Expose exactly one approved light. Configure the same ID in `private/satellite.env`. Use a private token file on the backend. The launcher defaults to `private/ha.token` and accepts a different `HOME_ASSISTANT_TOKEN_FILE` path. The [LAN exception](../adr/0017-trusted-home-network.md) permits unencrypted HTTP on the trusted home network.

```dotenv
HOME_ASSISTANT_URL=http://homeassistant.local
HOME_ASSISTANT_APPROVED_LIGHTS=light.example
ASSISTANT_SATELLITE_MCP=true
ASSISTANT_LIGHT_ALIASES=Desk,Study desk
```

Set aliases only for the approved light. The API accepts up to eight comma-separated aliases. Use `pnpm satellite:host read` to grant the workstation household reads. Restart the host after changing the environment file. Grant changes apply on the next turn without restarting.

## Terminal demo

In one terminal, start the built API.

```powershell
pnpm satellite:host
```

In a second terminal, start the client.

```powershell
pnpm satellite:chat
```

Try `List lights`, `List all lights`, `Show all dimmers` or `Please show me my lights`, then `Is it on?`. The terminal and browser share a short summary. For one light it gives power and available brightness. Groups get a count. The browser speaks the summary and displays only the visualization with individual power badges and brightness bars sorted by friendly name. Multi-light results have local name search, power filtering and a scrollable list that fits the screen. Ask again for fresh readings. The live MCP grant still covers one light. Larger lists are simulated in tests. Ask `Get dimmer percentage`, `How bright is the desk light?` or `What percentage is it set to?` after selecting a light. Power must agree between REST and filtered MCP. Brightness comes from the REST snapshot, rounded to the nearest percent. An off light reports off even if a previous level is stored. These questions require only read access. Try `Is the desk light on?` with your configured alias. After `/reset`, asking `Is it on?` requires clarification. Use Ctrl+C to cancel an active turn and `/exit` to leave. Stop the host with Ctrl+C.

The client automatically uses the host key when provisioned. To use another workstation key set `ASSISTANT_SATELLITE_KEY_FILE` and set `PORT` to the intended API port in the client shell. Confirm the API owns that port before connecting. Never point the terminal at a Home Assistant token.

## Phrase variations

`Turn on the desk light and dim it to fifty percent` is one brightness request against a single approved light. The parser also accepts `dim them` for a single named target. It never sends an initial power command. Ambiguous targets and out-of-range levels require clarification.

The same parser handles terminal input, typed browser messages and voice transcripts. For instance, `Switch on the desk light` and `Turn the desk light on` request the same authorized action. `Dim it to fifty percent`, `Set it to half brightness` and `Set it to 50%` request the same brightness. Use [command aliases](../infrastructure/configuration.md#command-aliases) for household vocabulary. The separate `ASSISTANT_LIGHT_ALIASES` setting names the device.

## Paired browser satellite

To share the approved light with paired browsers, set `ASSISTANT_BROWSER_LIGHTS=true` alongside `ASSISTANT_SATELLITE_MCP=true` in `private/satellite.env`. Start the built host API on port 3100. The Compose web service proxies `/api/browser/lights` and `/api/browser/phrases` to that host listener through Docker Desktop. Set `ASSISTANT_BROWSER_PORT` to the actual local web port if you override 4200. A changed host API port also requires updating the web service's `DEV_LIGHTS_PROXY` target.

Open [Satellite](http://127.0.0.1:4200/satellite) and [pair the browser](README.md#browser-satellite). Ask “List lights” and then “Is it on?”. **New chat** clears the reference. General conversation still uses the Docker model. If the host stops, lighting prompts report an error and never fall back to the model. After a workstation reboot, run `pnpm satellite:host` again. After changing backend code, rebuild the API first.

This option grants every paired local browser read access to the configured light. The host checks the current browser session for each turn and again after name lookup. Sign out to revoke a session. The terminal key and grants are independent.

## Power and brightness

These commands can operate a physical light. Confirm the exact entity and its linked automations before enabling them. Run `pnpm satellite:host writer-key` once to create a dedicated server-side key. It refuses to overwrite an existing key. In `private/satellite.env`, add the following settings alongside the read configuration, replacing the example with the same single approved dimmer. Leave scene settings unset.

```dotenv
ASSISTANT_WRITER_KEY_FILE=private/satellite/writer.key
HOME_ASSISTANT_WRITABLE_LIGHTS=light.example
ASSISTANT_BROWSER_LIGHT_WRITES=true
```

Restart the host. The browser write flag applies to **all paired local browser sessions**, including existing sessions. Run `pnpm satellite:host write` separately for the terminal. No client receives the writer key. The backend accepts only explicit power and brightness commands for the configured light. It uses REST to inspect the target, dispatch once and check the resulting state. MCP remains read-only.

For example, on an authorized desk lamp use `Turn on the desk light`, `Dim it to 50 percent` or `Turn it off`. Brightness accepts whole percentages from 1 to 100. Use the full name again after a reset, failed command or uncertain outcome. Check the physical device before repeating any interrupted command.

To restore read-only access, run `pnpm satellite:host read` for the terminal and set `ASSISTANT_BROWSER_LIGHT_WRITES=false` for browsers. Restart the host after editing settings. To disable all browser light access, also set `ASSISTANT_BROWSER_LIGHTS=false`. To disable the backend writer itself, remove the writer key path and writable light setting and restart.

## Operator controls

| Command                      | Effect                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `pnpm satellite:host chat`   | Remove household grants.                                                                                               |
| `pnpm satellite:host read`   | Grant approved reads and remove write access.                                                                          |
| `pnpm satellite:host write`  | Grant read and write scopes. The [Phase 7 writer](api.md#optional-lighting-writer) must also be separately configured. |
| `pnpm satellite:host revoke` | Reject the workstation key.                                                                                            |
| `pnpm satellite:host rotate` | Replace the key, restore base access and clear household grants.                                                       |

For authorized simulations, try `Turn it on` and `Dim it to 50 percent`. After sending a command once, the host reads Home Assistant immediately and checks again every 250 ms for up to five seconds by default, within the ten-second action deadline. Brightness may differ by two units on the 0–255 scale. See [verification settings](../infrastructure/configuration.md). Both clients show the last valid reading when verification fails, if available. A verified reply confirms Home Assistant reported the requested state after acknowledging the command. It cannot prove the light physically changed. If the result is uncertain, check Home Assistant before issuing any further command. No MCP writes are supported. For rollback, revoke the host identity, stop the host and remove the satellite settings. Compose and manual controls remain independent.

For 401 check the key and revocation status. For 403 check both the workstation grant and backend configuration. For unknown state check exposure, exact names, token validity and [MCP discovery](mcp.md#11-inspect-the-catalog-over-the-trusted-home-lan). General chat uses the configured local model and never executes model responses as commands.

## Browser sign-in

Use the [integrated household API](../deployment/README.md#integrated-household-api). No new Home Assistant account is needed for an existing user. For a shared speaker prefer a dedicated non-administrator account. Anyone near a listening browser can issue commands under its signed-in user.

1. Copy [the template](../../config/satellites.example.json) to the ignored `private/satellites.json`. Replace the example user ID with the 32-character Home Assistant user ID from Home Assistant. The ID identifies the account and is distinct from the display name, person entity or token.
2. Use only `id`, `userId` and `control` for browser profiles. The ID must start with a lowercase letter and contain at most 48 lowercase letters, digits or hyphens. Up to 32 profiles are supported. Omitted or false `control` allows reads only. Enabling control still requires the API writer allowlist and browser write grant. All profiles share the API inventory, currently limited to one approved light. Remove obsolete `devices`, `area` and `speech` fields before activation. The API rejects them to prevent silent permission changes.
3. Follow [activation](../deployment/README.md#home-assistant-satellite-sign-in). Visit [Satellite](http://127.0.0.1:4200/satellite) and select **Continue with Home Assistant**. With multiple browser profiles for one user, bookmark a specific profile such as [office](http://127.0.0.1:4200/satellite?satellite=office). The API verifies the account before accepting the selection. Without a selector exactly one browser assignment must match. Sign out to change profiles. Separate browser profiles isolate simultaneous clients.
4. Select **Enable local voice for this session** if desired. Try **List lights**. Home Assistant manages devices and areas. There is no per-satellite room filter.

Only Home Assistant receives your password. The API holds OAuth tokens in memory. The browser receives an HttpOnly session for eight hours or until API restart. Sign out in Settings to end the session and request remote revocation. To revoke a lost browser, delete its refresh token under your Home Assistant profile security settings. Subsequent protected requests must reauthenticate. If Home Assistant is offline, authenticated operations fail closed. Existing independent HA automations remain available.

## Docker terminal

Use this optional CLI for a separate, non-browser satellite on the workstation. It shares the web container's network namespace on loopback and publishes no ports. It does not capture audio. The browser alone needs no long-lived token.

1. Generate a separate long-lived access token under the intended user's Home Assistant profile, then save it in `private/satellite.token` with access limited to the operator and container user. Do not use the household integration token. Never paste a token into a URL, chat or a shell argument.
2. Compute its fingerprint locally. The helper prints only the digest and makes no network requests.

```powershell
$env:ASSISTANT_HA_TOKEN_FILE = (Resolve-Path private/satellite.token).Path
node scripts/satellite-chat.mjs --fingerprint
Remove-Item Env:ASSISTANT_HA_TOKEN_FILE
```

3. Add a second entry to `satellites` with a different ID, its owner and control flag. Add `tokenSha256` with that digest. This binds one credential to one satellite even when the same user owns several. Token entries cannot sign in through browser OAuth.
4. Activate the configuration as above, then run from the repository root while web is running.

```powershell
docker compose -f compose.yaml -f deployment/local/compose.satellite.yaml run --rm --build --no-deps satellite
```

Use `/exit` to leave. For rotation, delete the old token in Home Assistant, replace the local file, update the digest, apply the assignments and recreate the client. Revoking the token blocks its next authenticated operation even if the file remains.

Future tablet and headless deployments require a separate transport decision. Keep this configuration on loopback. One listening browser per room reduces echo. Duplicate suppression covers identical resolved voice writes, not all possible interpretations of the same sound.
