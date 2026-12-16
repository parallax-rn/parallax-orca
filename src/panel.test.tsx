import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panel from './panel.tsx'
import type { DoctorResult, WorkspaceSnapshot } from './protocol.ts'

let view: TestPanel | undefined
afterEach(async () => {
  await view?.unmount()
  view = undefined
})

const sampleDoctor: DoctorResult = {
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
      fix: 'Boot an Android AVD with `emulator -avd <name>`.'
    },
    {
      status: 'fail',
      label: 'Metro',
      detail: 'not reachable at http://localhost:8081',
      fix: 'Start Metro or run `adb reverse tcp:8081 tcp:8081`.'
    }
  ],
  counts: { ok: 1, warn: 1, fail: 1, info: 0 },
  rawOutput: '[ok] Booted simulator: iPhone 17 Pro\n[fail] Metro: not reachable',
  exitCode: 1,
  cwd: '/Users/dev/my-rn-app',
  workspaceName: 'my-rn-app',
  error: null
}

test('renders doctor checklist with Fix text, filters issues, and opens setup terminals', async () => {
  const setupCalls: string[] = []
  const askCalls: (string | undefined)[] = []

  const snapshot: WorkspaceSnapshot = {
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
  }

  const host = mockHost({
    requests: {
      'parallax.context': () => snapshot,
      'parallax.doctor': () => sampleDoctor,
      'parallax.setup': ({ agent }) => {
        setupCalls.push(agent)
        return { ok: true, terminalId: `term-${agent}`, command: `npx -y @parallax-rn/mcp setup ${agent}` }
      },
      'parallax.askAgent': (input) => {
        askCalls.push(input?.terminalId)
        return { ok: true, terminalId: input?.terminalId ?? 't-claude' }
      }
    }
  })

  view = await mount(panel, { host })

  assert.ok(view.find({ text: /Booted simulator/ }))
  assert.ok(view.find({ text: /Boot an Android AVD/ }))
  assert.ok(view.find({ text: /adb reverse tcp:8081/ }))

  // Filter to issues only: passing item disappears while warn/fail stay visible.
  assert.ok(view.find({ type: 'Text', text: 'Booted simulator' }))
  await view.press({ role: 'button', text: 'Issues (2)' })
  assert.equal(view.find({ type: 'Text', text: 'Booted simulator' }), null)
  assert.ok(view.find({ type: 'Text', text: 'Metro' }))

  // Setup buttons open Claude Code, Codex and Antigravity terminals.
  await view.press({ role: 'button', text: 'Setup Claude Code' })
  await view.press({ role: 'button', text: 'Setup Codex' })
  await view.press({ role: 'button', text: 'Setup Antigravity' })
  assert.deepEqual(setupCalls, ['claude', 'codex', 'agy'])

  // Single agent target is auto-selected; Ask the agent sends to it.
  await view.press({ role: 'button', text: 'Ask the agent' })
  assert.deepEqual(askCalls, ['t-claude'])
  assert.ok(view.find({ text: /Review it and press Enter/ }))

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('shows target terminal picker when multiple terminals exist', async () => {
  const askCalls: (string | undefined)[] = []

  const snapshot: WorkspaceSnapshot = {
    workspaceId: 'ws-1',
    workspaceName: 'expo-app',
    branch: 'feat/sdk57',
    targets: [
      {
        terminalId: 't-claude',
        label: 'claude - Claude Code (working)',
        agent: 'claude',
        state: 'working',
        isAgent: true
      },
      {
        terminalId: 't-codex',
        label: 'codex - Codex (waiting)',
        agent: 'codex',
        state: 'waiting',
        isAgent: true
      }
    ],
    defaultTerminalId: 't-codex'
  }

  const host = mockHost({
    requests: {
      'parallax.context': () => snapshot,
      'parallax.doctor': () => sampleDoctor,
      'parallax.askAgent': (input) => {
        askCalls.push(input?.terminalId)
        return { ok: true, terminalId: input?.terminalId }
      }
    }
  })

  view = await mount(panel, { host })

  assert.equal(view.valueOf({ label: 'Target terminal' }), 't-codex')
  await view.select({ label: 'Target terminal' }, 't-claude')
  await view.press({ role: 'button', text: 'Ask the agent' })

  assert.deepEqual(askCalls, ['t-claude'])
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('header shows the worst doctor status and the desktop app button opens the download page', async () => {
  const host = mockHost({
    requests: {
      'parallax.context': () => ({
        workspaceId: 'ws-1',
        workspaceName: 'my-rn-app',
        branch: 'main',
        targets: [],
        defaultTerminalId: null
      }),
      'parallax.doctor': () => sampleDoctor
    }
  })

  view = await mount(panel, { host })

  // sampleDoctor has one failing row: the header badge is the danger one.
  const badge = view.find({ type: 'Badge', text: '1 failing' })
  assert.ok(badge)
  assert.equal(badge.props.tone, 'danger')
  assert.ok(view.find({ type: 'Image' }))

  await view.press({ role: 'button', text: 'Get the Parallax app' })
  assert.deepEqual(host.callsOf('shell.openExternal'), [{ url: 'https://parallax-rn.dev/download' }])
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})
