import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { ASK_AGENT_PROMPT, createActivate, type CommandOutput } from './worker.ts'

function baseHostResults() {
  return {
    'workspace.readContext': {
      workspaceId: 'ws-1',
      branch: 'main',
      displayName: 'my-rn-app',
      terminals: [
        { id: 't-claude', title: 'Claude Code' },
        { id: 't-metro', title: 'Metro' }
      ]
    },
    'workspace.list': {
      workspaces: [
        {
          id: 'ws-1',
          kind: 'worktree',
          name: 'my-rn-app',
          path: '/Users/dev/my-rn-app',
          branch: 'main',
          hostId: 'local'
        }
      ],
      truncated: false
    },
    'agents.list': {
      agents: [
        {
          terminalId: 't-claude',
          title: 'Claude Code',
          agent: 'claude',
          state: 'waiting',
          stateStartedAt: 100
        }
      ]
    },
    'terminal.create': { terminalId: 't-setup' },
    'terminal.sendText': { accepted: true }
  }
}

test('doctor runs in the active local workspace folder and parses non-zero exit output', async () => {
  let receivedCwd: string | null = null
  const mockRunner = async (cwd: string | null): Promise<CommandOutput> => {
    receivedCwd = cwd
    return {
      stdout: [
        'Parallax doctor: device tools ready; app tools NOT ready.',
        '[ok] Android adb: adb 1.0.41',
        '[fail] Metro: not reachable at http://localhost:8081',
        '      Fix: Start Metro for the app.'
      ].join('\n'),
      stderr: '',
      exitCode: 1
    }
  }

  const host = mockHost({ results: baseHostResults() })
  const worker = await mountWorker({ default: createActivate({ runDoctor: mockRunner }) }, { host })

  const report = await worker.request('parallax.doctor')
  assert.equal(receivedCwd, '/Users/dev/my-rn-app')
  assert.equal(report.error, null)
  assert.equal(report.exitCode, 1)
  assert.deepEqual(report.counts, { ok: 1, warn: 0, fail: 1, info: 0 })
  assert.equal(report.items[1].fix, 'Start Metro for the app.')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('doctor does not pass remote SSH workspace path as local cwd and reports ENOENT clearly', async () => {
  let receivedCwd: string | null = 'sentinel'
  const mockRunner = async (cwd: string | null): Promise<CommandOutput> => {
    receivedCwd = cwd
    return {
      stdout: '',
      stderr: '',
      exitCode: null,
      errorCode: 'ENOENT',
      errorMessage: 'spawn npx ENOENT'
    }
  }

  const results = baseHostResults()
  results['workspace.list'].workspaces[0].hostId = 'ssh:remote-box'

  const host = mockHost({ results })
  const worker = await mountWorker({ default: createActivate({ runDoctor: mockRunner }) }, { host })

  const report = await worker.request('parallax.doctor')
  assert.equal(receivedCwd, null)
  assert.ok(report.error)
  assert.match(report.error, /PATH/i)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('doctor failing before any checklist gives one error with a hint and no duplicate summary', async () => {
  const mockRunner = async (): Promise<CommandOutput> => ({
    stdout: '',
    stderr: 'sh: parallax-mcp: command not found',
    exitCode: 127
  })
  const host = mockHost({ results: baseHostResults() })
  const worker = await mountWorker({ default: createActivate({ runDoctor: mockRunner }) }, { host })

  const report = await worker.request('parallax.doctor')
  assert.equal(report.summary, null)
  assert.deepEqual(report.items, [])
  assert.ok(report.error)
  assert.match(report.error, /command not found/)
  assert.match(report.error, /Open a React Native project folder/)
  await worker.deactivate()
})

test('setup opens an Orca terminal for claude, codex or agy without answering prompts', async () => {
  const host = mockHost({ results: baseHostResults() })
  const worker = await mountWorker({ default: createActivate() }, { host })

  const claudeRes = await worker.request('parallax.setup', { agent: 'claude' })
  assert.equal(claudeRes.ok, true)
  assert.equal(claudeRes.command, 'npx -y @parallax-rn/mcp setup claude')

  const codexRes = await worker.request('parallax.setup', { agent: 'codex' })
  assert.equal(codexRes.ok, true)
  assert.equal(codexRes.command, 'npx -y @parallax-rn/mcp setup codex')

  const agyRes = await worker.request('parallax.setup', { agent: 'agy' })
  assert.equal(agyRes.ok, true)
  assert.equal(agyRes.command, 'npx -y @parallax-rn/mcp setup agy')

  const calls = host.callsOf('terminal.create')
  assert.equal(calls.length, 3)
  assert.deepEqual(calls[0], {
    workspaceId: 'ws-1',
    title: 'Parallax setup (Claude Code)',
    command: 'npx -y @parallax-rn/mcp setup claude'
  })
  assert.deepEqual(calls[1], {
    workspaceId: 'ws-1',
    title: 'Parallax setup (Codex)',
    command: 'npx -y @parallax-rn/mcp setup codex'
  })
  assert.deepEqual(calls[2], {
    workspaceId: 'ws-1',
    title: 'Parallax setup (Antigravity)',
    command: 'npx -y @parallax-rn/mcp setup agy'
  })
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('askAgent inserts the platform-neutral prompt with enter: false', async () => {
  const host = mockHost({ results: baseHostResults() })
  const worker = await mountWorker({ default: createActivate() }, { host })

  const res = await worker.request('parallax.askAgent', {})
  assert.equal(res.ok, true)
  assert.equal(res.terminalId, 't-claude')

  const calls = host.callsOf('terminal.sendText')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], {
    terminalId: 't-claude',
    text: ASK_AGENT_PROMPT,
    enter: false
  })
  assert.match(ASK_AGENT_PROMPT, /status/)
  assert.match(ASK_AGENT_PROMPT, /app_errors/)
  assert.match(ASK_AGENT_PROMPT, /app_logs/)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('context leaves defaultTerminalId null when no agent is detected', async () => {
  const results = baseHostResults()
  results['agents.list'].agents = []
  const host = mockHost({ results })
  const worker = await mountWorker({ default: createActivate() }, { host })

  const snap = await worker.request('parallax.context')
  assert.equal(snap.defaultTerminalId, null)
  assert.equal(snap.targets.length, 2)
  assert.equal(snap.targets[0].isAgent, false)

  const askRes = await worker.request('parallax.askAgent', {})
  assert.equal(askRes.ok, false)
  assert.equal(host.callsOf('terminal.sendText').length, 0)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})
