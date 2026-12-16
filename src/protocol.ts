// Panel <-> worker contract shared by src/panel.tsx and src/worker.ts.
import type { DoctorCounts, DoctorItem } from './doctor-parser.ts'

export type { DoctorCounts, DoctorItem, DoctorStatus } from './doctor-parser.ts'

export type SetupAgent = 'claude' | 'codex' | 'agy'

export type AgentState = 'working' | 'blocked' | 'waiting' | 'done'

export interface AgentTarget {
  terminalId: string
  label: string
  agent: string | null
  state: AgentState | null
  isAgent: boolean
}

export interface WorkspaceSnapshot {
  workspaceId: string | null
  workspaceName: string | null
  branch: string | null
  targets: AgentTarget[]
  defaultTerminalId: string | null
}

export interface DoctorResult {
  summary: string | null
  items: DoctorItem[]
  counts: DoctorCounts
  rawOutput: string
  exitCode: number | null
  cwd: string | null
  workspaceName: string | null
  error: string | null
}

export interface SetupResult {
  ok: boolean
  terminalId?: string
  command?: string
  error?: string
}

export interface AskAgentResult {
  ok: boolean
  terminalId?: string
  prompt?: string
  error?: string
}

declare module 'orca' {
  interface PluginRequests {
    'parallax.context': { output: WorkspaceSnapshot }
    'parallax.doctor': { output: DoctorResult }
    'parallax.setup': { input: { agent: SetupAgent }; output: SetupResult }
    'parallax.askAgent': { input: { terminalId?: string }; output: AskAgentResult }
  }
}
