# Parallax for React Native (Orca Plugin)

![Parallax: See your React Native app from Orca](assets/cover.png)

An Orca ADE plugin that connects Orca-launched AI agents to [`@parallax-rn/mcp`](https://www.npmjs.com/package/@parallax-rn/mcp) and adds a minimal **Parallax** sidebar panel.

## About Parallax

[Parallax](https://parallax-rn.dev) is a devtool that gives an AI agent (through MCP) and you (in a desktop app) the same live view of a running React Native app: device screen and input, logs, errors, component tree and performance. It is closed source and free to use during the beta.

- **This plugin works on its own.** It needs no desktop app: it offers the MCP server to Orca agents and adds the doctor and setup panel.
- **The Parallax desktop app (macOS) is a separate, optional download:** [parallax-rn.dev/download](https://parallax-rn.dev/download). It shows what the agent sees in a window (device screen, logs, Build and Checks tabs).
- **Data:** this plugin and the `@parallax-rn/mcp` package send nothing anywhere. Only the desktop app sends crash reports and usage counts, on by default in the beta (see the license on the website).

## What this plugin does

1. **Declares the `parallax` MCP server** (`contributes.mcpServers`): offers `npx -y @parallax-rn/mcp` to agents launched by Orca. It is listed in Settings → MCP servers under **From plugins**. Checked 2026-12-16: a Claude Code session started in Orca received the server from the plugin (a test name, `parallax-orca-check`, was used so that it could not be mistaken for the agent's own registration; its `status` answered `Parallax 0.1.0-beta.19`). Fresh sessions of Antigravity CLI (1.5.32) and Codex (0.177.4) in Orca 1.4.311 did **not** receive it (tested with the same unique name), so for them use the **Setup Antigravity** and **Setup Codex** buttons.
2. **Status & Doctor panel**: runs `npx -y @parallax-rn/mcp doctor` in the active local workspace folder and displays every checklist line (`[ok]`, `[warn]`, `[fail]`) together with its `Fix` guidance as emitted, across iOS, Android, bare React Native, and Expo checks.
3. **Agent setup buttons**: opens an Orca terminal running `npx -y @parallax-rn/mcp setup claude`, `setup codex` or `setup agy` (Antigravity CLI; needs `@parallax-rn/mcp` beta.19 or newer). You review the diff and answer prompts directly in that terminal; the plugin never answers prompts for you.
4. **Ask the agent**: inserts a platform-neutral diagnostic prompt (`status`, `app_errors`, `app_logs`) into the active agent terminal with `enter: false` so you can review it and press Enter yourself.
5. **Header status and desktop app link**: a badge in the panel header summarises the doctor result (green all ok, amber warnings, red failing), and a button opens the optional [Parallax desktop app download page](https://parallax-rn.dev/download) in your browser.

![The Parallax panel in Orca](assets/screenshot-ready.png)

### What this plugin does not do

- No `file:line` jumps (Orca's `editor.open` API does not accept a line number).
- No component tree view, no logs or errors pane, and no direct connection to Parallax's internal core socket.
- No device selection when multiple simulators or emulators are running; the panel shows what `doctor` reports and the agent chooses the device via MCP tools.

## Requirements and compatibility

- **Orca**: `>= 1.4.276` (manifest format 2 with `contributes.mcpServers`). Checked with Orca CLI `1.4.283`.
- **Host OS**: macOS.
- **Devices**:
  - **iOS simulator** (checked on macOS 26, Apple silicon).
  - **Android emulator** (checked on AVD Pixel 9 Pro XL, Android 15). If an app on the emulator cannot reach Metro, run `adb reverse tcp:<Metro port> tcp:<Metro port>`.
  - **Android phones**: emulators checked; phones: see the Parallax guide.
- **React Native projects**:
  - **Bare React Native** and **Expo development builds** (checked on React Native **0.85 to 0.88**, Expo SDK **56 and 57**).
  - **Expo Go**: not checked.
  - **Metro**: must be reachable via `localhost` (starting Metro with `--host lan` may answer 401; not checked).
  - **Expo network inspection**: requires the Parallax SDK in your app entry:
    ```js
    if (__DEV__) { require('@parallax-rn/sdk').start(); }
    ```

## Licensing

- **This plugin repository** is licensed under the [MIT License](./LICENSE).
- **`@parallax-rn/mcp` is closed source** and distributed on npm under its own free beta license. Parallax itself is not open source. This plugin communicates with Parallax solely through the public `@parallax-rn/mcp` CLI and MCP server.

## Permissions and privacy

This plugin uses Orca's `trusted-worker` execution profile ("Full access" in Orca) so the worker can spawn `npx -y @parallax-rn/mcp doctor` in the active workspace folder and interact with workspace terminals.

Declared capabilities:
- `workspace:read` — read the active workspace context and resolve its local folder path via `workspace.list`.
- `agent:read` — list running agents in the focused workspace for the **Ask the agent** target picker.
- `terminal:send` — open a setup terminal (`terminal.create`) and insert the diagnostic prompt without pressing Enter (`terminal.sendText`).

This plugin collects **no telemetry, no analytics, and no user data**, requires no account, and makes no network requests of its own.

## Development and checks

```bash
orca plugin validate .
orca plugin inspect .
orca plugin test .
orca plugin check .
```

To test locally in Orca, add this folder via **Settings → Plugins → Development folders**.

## Known issues

- **Duplicate `parallax` MCP server**: if you both enable this plugin (`mcpServers: [{ name: "parallax", ... }]`) and run `npx -y @parallax-rn/mcp setup claude`, `setup codex` or `setup agy`, an agent may have two registrations named `parallax`. In one Antigravity session in Orca with its own registration the list showed one `parallax` server with 20 tools (no doubling), but that session did not receive the plugin's server at all (see above), so a real name clash was **not observed**. Claude Code with its own registration was not checked.
- **`npx` on the worker `PATH`**: if Node.js is installed through a version manager (`nvm`, `fnm`, `volta`), Orca's GUI worker process may not inherit the shell `PATH` containing `npx`. On the maintainer's machine (Node through nvm, Orca 1.4.283 and 1.4.311) the panel's Run doctor worked, so `npx` was found; other setups are **not verified**. If `npx` is not found (`ENOENT`), the panel displays an error and you can run `npx -y @parallax-rn/mcp doctor` directly in an Orca terminal.
- **Orca Mobile Emulator collision (iOS and Android)**: running Orca's built-in Mobile Emulator (`serve-sim` on iOS, `adb` on Android) at the same time as Parallax's device layer on the same simulator or emulator has **not been measured**. On iOS, a running helper can hold the simulator and Orca's emulator pane switches the simulator keyboard layout while focused; on Android, concurrent `adb` device layers are likewise unmeasured. Avoid driving the same device with both simultaneously.
- **Manifest `publisher` field**: Orca's web listing instructions mention setting `publisher`, while Orca's manifest reference and CLI (`>= 1.4.246`) deprecate it and derive the publisher from the repository owner. This plugin omits `publisher` to match `orca plugin validate`.
