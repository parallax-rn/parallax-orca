// Scenarios rendered by `orca plugin check` and `orca plugin shot --scenario`.
import { defineCheck } from 'orca/testing'

export default defineCheck({
  ready: {
    requests: {
      'parallax.context': {
        workspaceId: 'ws-1',
        workspaceName: 'my-rn-app',
        branch: 'main',
        targets: [
          {
            terminalId: 't-claude',
            label: 'claude - Claude Code (waiting)',
            agent: 'claude',
            state: 'waiting',
            isAgent: true
          }
        ],
        defaultTerminalId: 't-claude'
      },
      'parallax.doctor': {
        summary: 'Parallax doctor: device tools ready; app tools ready.',
        items: [
          {
            status: 'ok',
            label: 'Booted simulator',
            detail: 'iPhone 17 Pro (iOS 26.3)',
            fix: null
          },
          {
            status: 'ok',
            label: 'Android adb',
            detail: 'adb 1.0.41 (Pixel 9 Pro XL, Android 15)',
            fix: null
          },
          {
            status: 'ok',
            label: 'Metro',
            detail: 'reachable at http://localhost:8081',
            fix: null
          },
          {
            status: 'ok',
            label: 'React Native version',
            detail: '0.87.1 (bare, Hermes, new architecture)',
            fix: null
          },
          {
            status: 'ok',
            label: 'Parallax SDK',
            detail: 'connected (0.1.0-beta.19)',
            fix: null
          }
        ],
        counts: { ok: 5, warn: 0, fail: 0, info: 0 },
        rawOutput:
          'Parallax doctor: device tools ready; app tools ready.\n[ok] Booted simulator: iPhone 17 Pro (iOS 26.3)\n[ok] Android adb: adb 1.0.41\n[ok] Metro: reachable at http://localhost:8081',
        exitCode: 0,
        cwd: '/Users/dev/my-rn-app',
        workspaceName: 'my-rn-app',
        error: null
      }
    }
  },
  issues: {
    requests: {
      'parallax.context': {
        workspaceId: 'ws-2',
        workspaceName: 'expo-dev-app',
        branch: 'feat/android-check',
        targets: [
          {
            terminalId: 't-claude',
            label: 'claude - Claude Code (waiting)',
            agent: 'claude',
            state: 'waiting',
            isAgent: true
          },
          {
            terminalId: 't-codex',
            label: 'codex - Codex (done)',
            agent: 'codex',
            state: 'done',
            isAgent: true
          }
        ],
        defaultTerminalId: 't-claude'
      },
      'parallax.doctor': {
        summary: 'Parallax doctor: device tools ready; app tools NOT ready.',
        items: [
          {
            status: 'ok',
            label: 'Booted simulator',
            detail: 'iPhone 17 Pro (iOS 26.3)',
            fix: null
          },
          {
            status: 'warn',
            label: 'Booted emulator',
            detail: 'no emulator is booted',
            fix: 'Boot an Android AVD with `emulator -avd <name>`, and run `adb reverse tcp:8081 tcp:8081` if the app cannot reach Metro.'
          },
          {
            status: 'fail',
            label: 'Metro',
            detail: 'not reachable at http://localhost:8081 (fetch failed).',
            fix: 'Start Metro on localhost (for example `npx expo start --dev-client` or `npx react-native start`).'
          },
          {
            status: 'warn',
            label: 'Parallax SDK',
            detail: 'Expo network requests need @parallax-rn/sdk.',
            fix: "Add `if (__DEV__) { require('@parallax-rn/sdk').start(); }` in your app entry."
          }
        ],
        counts: { ok: 1, warn: 2, fail: 1, info: 0 },
        rawOutput:
          'Parallax doctor: device tools ready; app tools NOT ready.\n[ok] Booted simulator: iPhone 17 Pro (iOS 26.3)\n[warn] Booted emulator: no emulator is booted\n[fail] Metro: not reachable at http://localhost:8081',
        exitCode: 1,
        cwd: '/Users/dev/expo-dev-app',
        workspaceName: 'expo-dev-app',
        error: null
      }
    }
  },
  missingNpx: {
    requests: {
      'parallax.context': {
        workspaceId: 'ws-1',
        workspaceName: 'my-rn-app',
        branch: 'main',
        targets: [],
        defaultTerminalId: null
      },
      'parallax.doctor': {
        summary: null,
        items: [],
        counts: { ok: 0, warn: 0, fail: 0, info: 0 },
        rawOutput: '',
        exitCode: null,
        cwd: '/Users/dev/my-rn-app',
        workspaceName: 'my-rn-app',
        error:
          'Could not find `npx` on the worker PATH. If Node is managed by nvm, fnm, or Volta, the GUI worker PATH may not include it. Run `npx -y @parallax-rn/mcp doctor` in an Orca terminal instead.'
      }
    }
  }
})
