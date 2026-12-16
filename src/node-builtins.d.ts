// Minimal Node built-in typings for src/worker.ts so `tsc -p .` passes with zero dependencies.
declare module 'node:child_process' {
  export interface ChildProcessStream {
    setEncoding(encoding: 'utf8'): void
    on(event: 'data', listener: (chunk: string) => void): this
  }

  export interface ChildProcess {
    stdout: ChildProcessStream | null
    stderr: ChildProcessStream | null
    killed: boolean
    kill(signal?: string): boolean
    on(event: 'error', listener: (err: Error & { code?: string }) => void): this
    on(event: 'close', listener: (code: number | null, signal: string | null) => void): this
  }

  export interface SpawnOptions {
    cwd?: string
    stdio?: ['ignore' | 'pipe', 'ignore' | 'pipe', 'ignore' | 'pipe']
    shell?: boolean
  }

  export function spawn(
    command: string,
    args: readonly string[],
    options?: SpawnOptions
  ): ChildProcess
}
