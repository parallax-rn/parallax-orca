// Orca trusted worker for Parallax for React Native.
// Talks to Parallax only through the public `@parallax-rn/mcp` CLI via `npx`.
import { spawn } from 'node:child_process'
import type { OrcaWorkerApi } from 'orca/worker'
import { parseDoctorOutput } from './doctor-parser.ts'
import type {
  AgentTarget,
  AskAgentResult,
  DoctorResult,
  SetupAgent,
  SetupResult,
  WorkspaceSnapshot
} from './protocol.ts'

export const ASK_AGENT_PROMPT =
  'Use the Parallax MCP tools to inspect the running React Native app: start with status, then check app_errors and app_logs, and summarize what you find.'

const SETUP_TITLES: Record<SetupAgent, string> = {
  claude: 'Parallax setup (Claude Code)',
  codex: 'Parallax setup (Codex)',
  agy: 'Parallax setup (Antigravity)'
}

export const DOCTOR_TIMEOUT_MS = 45_000
const MAX_OUTPUT_BYTES = 256 * 1024

export interface CommandOutput {
  stdout: string
  stderr: string
  exitCode: number | null
  errorCode?: string
  errorMessage?: string
  timedOut?: boolean
}

export type DoctorRunner = (cwd: string | null, signal?: AbortSignal) => Promise<CommandOutput>

export function runDoctorProcess(cwd: string | null, signal?: AbortSignal): Promise<CommandOutput> {
  return new Promise((resolve) => {
    const child = spawn('npx', ['-y', '@parallax-rn/mcp', 'doctor'], {
      cwd: cwd ?? undefined,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    })

    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false

    const finish = (result: CommandOutput): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(result)
    }

    const onAbort = (): void => {
      if (!child.killed) {
        child.kill('SIGTERM')
      }
      finish({
        stdout,
        stderr,
        exitCode: null,
        errorCode: 'ABORTED',
        errorMessage: 'Doctor run was cancelled.'
      })
    }

    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort)

    const timer = setTimeout(() => {
      timedOut = true
      if (!child.killed) {
        child.kill('SIGTERM')
      }
    }, DOCTOR_TIMEOUT_MS)

    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.slice(0, MAX_OUTPUT_BYTES - stdout.length)
      }
    })

    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.slice(0, MAX_OUTPUT_BYTES - stderr.length)
      }
    })

    child.on('error', (err) => {
      finish({
        stdout,
        stderr,
        exitCode: null,
        errorCode: err.code,
        errorMessage: err.message
      })
    })

    child.on('close', (code) => {
      finish({
        stdout,
        stderr,
        exitCode: code,
        timedOut
      })
    })
  })
}

interface ActiveWorkspace {
  workspaceId: string | null
  workspaceName: string | null
  branch: string | null
  path: string | null
  terminals: { id: string; title?: string }[]
}

async function resolveActiveWorkspace(orca: OrcaWorkerApi): Promise<ActiveWorkspace> {
  if (!orca.host.has('workspace.readContext')) {
    return { workspaceId: null, workspaceName: null, branch: null, path: null, terminals: [] }
  }

  const ctx = await orca.host.call('workspace.readContext')
  if (!ctx) {
    return { workspaceId: null, workspaceName: null, branch: null, path: null, terminals: [] }
  }

  let path: string | null = null
  if (ctx.workspaceId && orca.host.has('workspace.list')) {
    try {
      const listed = await orca.host.call('workspace.list')
      const match = listed.workspaces.find((w) => w.id === ctx.workspaceId)
      // Only run local npx in a local workspace folder (never pass an SSH/remote path as cwd).
      if (match && (match.hostId === null || match.hostId === 'local')) {
        path = match.path
      }
    } catch (err) {
      orca.log(`workspace.list failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return {
    workspaceId: ctx.workspaceId ?? null,
    workspaceName: ctx.displayName || null,
    branch: ctx.branch || null,
    path,
    terminals: ctx.terminals ?? []
  }
}

function formatAgentLabel(agent: string | null, title: string | null, state: string | null): string {
  const parts: string[] = []
  if (agent) parts.push(agent)
  if (title && title !== agent) parts.push(title)
  const base = parts.length > 0 ? parts.join(' - ') : 'Agent terminal'
  return state ? `${base} (${state})` : base
}

async function readWorkspaceSnapshot(orca: OrcaWorkerApi): Promise<WorkspaceSnapshot> {
  const active = await resolveActiveWorkspace(orca)
  const targets: AgentTarget[] = []
  const seen = new Set<string>()
  const agentCandidates: { terminalId: string; state: string; stateStartedAt: number }[] = []

  if (orca.host.has('agents.list')) {
    try {
      const { agents } = await orca.host.call('agents.list')
      for (const entry of agents) {
        if (!entry.terminalId || seen.has(entry.terminalId)) continue
        seen.add(entry.terminalId)
        targets.push({
          terminalId: entry.terminalId,
          label: formatAgentLabel(entry.agent, entry.title, entry.state),
          agent: entry.agent,
          state: entry.state,
          isAgent: true
        })
        agentCandidates.push({
          terminalId: entry.terminalId,
          state: entry.state,
          stateStartedAt: entry.stateStartedAt
        })
      }
    } catch (err) {
      orca.log(`agents.list failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  for (const term of active.terminals) {
    if (seen.has(term.id)) continue
    seen.add(term.id)
    targets.push({
      terminalId: term.id,
      label: term.title ? `${term.title} (terminal)` : `Terminal ${term.id}`,
      agent: null,
      state: null,
      isAgent: false
    })
  }

  // Pick a default only from detected agent terminals so we never auto-target e.g. Metro.
  let defaultTerminalId: string | null = null
  if (agentCandidates.length === 1) {
    defaultTerminalId = agentCandidates[0].terminalId
  } else if (agentCandidates.length > 1) {
    const ready = agentCandidates.filter((a) => a.state !== 'working')
    const pool = ready.length > 0 ? ready : agentCandidates
    pool.sort((a, b) => b.stateStartedAt - a.stateStartedAt)
    defaultTerminalId = pool[0].terminalId
  }

  return {
    workspaceId: active.workspaceId,
    workspaceName: active.workspaceName,
    branch: active.branch,
    targets,
    defaultTerminalId
  }
}

export function createActivate(deps?: { runDoctor?: DoctorRunner }): (orca: OrcaWorkerApi) => void {
  const runDoctor = deps?.runDoctor ?? runDoctorProcess

  return function activate(orca: OrcaWorkerApi): void {
    orca.panels.handle('parallax.context', async () => readWorkspaceSnapshot(orca))

    orca.panels.handle('parallax.doctor', async (_input, context): Promise<DoctorResult> => {
      const active = await resolveActiveWorkspace(orca)
      const result = await runDoctor(active.path, context.signal)
      const combinedRaw = [result.stdout, result.stderr].filter((s) => s.trim().length > 0).join('\n')
      // Parse stdout only: stderr text must not turn into a "summary" that repeats the error.
      const parsed = parseDoctorOutput(result.stdout)

      let error: string | null = null
      if (result.errorCode === 'ENOENT') {
        error =
          'Could not find `npx` on the worker PATH. If Node is managed by nvm, fnm, or Volta, the GUI worker PATH may not include it. Run `npx -y @parallax-rn/mcp doctor` in an Orca terminal instead.'
      } else if (result.timedOut) {
        error = `Timed out after ${Math.round(DOCTOR_TIMEOUT_MS / 1000)}s waiting for \`npx -y @parallax-rn/mcp doctor\`.`
      } else if (result.errorMessage) {
        error = result.errorMessage
      } else if (parsed.items.length === 0 && result.exitCode !== 0) {
        const snippet = combinedRaw.trim().split(/\r?\n/).slice(0, 4).join(' ')
        error = snippet || `Doctor exited with code ${String(result.exitCode)} and no checklist output.`
        if (/command not found/i.test(snippet)) {
          error +=
            ' This usually means the workspace folder itself is a package named @parallax-rn/mcp (npx runs the local, unbuilt copy). Open a React Native project folder instead.'
        }
      }

      return {
        summary: parsed.summary,
        items: parsed.items,
        counts: parsed.counts,
        rawOutput: combinedRaw,
        exitCode: result.exitCode,
        cwd: active.path,
        workspaceName: active.workspaceName,
        error
      }
    })

    orca.panels.handle('parallax.setup', async ({ agent }): Promise<SetupResult> => {
      const selected: SetupAgent | null = agent === 'claude' || agent === 'codex' || agent === 'agy' ? agent : null
      if (!selected) {
        return { ok: false, error: 'Unsupported agent. Choose Claude Code, Codex or Antigravity.' }
      }
      if (!orca.host.has('terminal.create')) {
        return { ok: false, error: 'This Orca version does not support terminal.create.' }
      }

      const active = await resolveActiveWorkspace(orca)
      if (!active.workspaceId) {
        return { ok: false, error: 'Focus a workspace first to open a setup terminal.' }
      }

      const command = `npx -y @parallax-rn/mcp setup ${selected}`
      const title = SETUP_TITLES[selected]
      const created = await orca.host.call('terminal.create', {
        workspaceId: active.workspaceId,
        title,
        command
      })
      return { ok: true, terminalId: created.terminalId, command }
    })

    orca.panels.handle('parallax.askAgent', async (input): Promise<AskAgentResult> => {
      if (!orca.host.has('terminal.sendText')) {
        return { ok: false, error: 'This Orca version does not support terminal.sendText.' }
      }

      const snapshot = await readWorkspaceSnapshot(orca)
      const terminalId = input?.terminalId || snapshot.defaultTerminalId
      if (!terminalId) {
        return {
          ok: false,
          error:
            'No agent terminal detected in the focused workspace. Start Claude Code or Codex, or choose a terminal.'
        }
      }

      const sent = await orca.host.call('terminal.sendText', {
        terminalId,
        text: ASK_AGENT_PROMPT,
        enter: false
      })
      if (!sent.accepted) {
        return { ok: false, error: 'Orca did not accept text for that terminal.' }
      }

      return { ok: true, terminalId, prompt: ASK_AGENT_PROMPT }
    })
  }
}

export default createActivate()
