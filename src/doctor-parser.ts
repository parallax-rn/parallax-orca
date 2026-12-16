export type DoctorStatus = 'ok' | 'warn' | 'fail' | 'info'

export interface DoctorItem {
  status: DoctorStatus
  label: string
  detail: string
  fix: string | null
}

export interface DoctorCounts {
  ok: number
  warn: number
  fail: number
  info: number
}

export interface ParsedDoctorOutput {
  summary: string | null
  items: DoctorItem[]
  counts: DoctorCounts
}

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g
const ITEM_PATTERN = /^\s*\[(ok|warn|fail|error|info|skip)\]\s+(.+)$/i
const FIX_PATTERN = /^\s+Fix:\s*(.+)$/i

function mapStatus(raw: string): DoctorStatus {
  const lower = raw.toLowerCase()
  if (lower === 'ok') return 'ok'
  if (lower === 'warn') return 'warn'
  if (lower === 'fail' || lower === 'error') return 'fail'
  return 'info'
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '')
}

/**
 * Parses the plain-text output of `npx -y @parallax-rn/mcp doctor`.
 * Preserves each check's wording and Fix text as emitted, without filtering by platform.
 */
export function parseDoctorOutput(rawText: string): ParsedDoctorOutput {
  const cleaned = stripAnsi(rawText)
  const lines = cleaned.split(/\r?\n/)

  const summaryLines: string[] = []
  const items: DoctorItem[] = []
  const counts: DoctorCounts = { ok: 0, warn: 0, fail: 0, info: 0 }

  for (const line of lines) {
    const itemMatch = ITEM_PATTERN.exec(line)
    if (itemMatch) {
      const status = mapStatus(itemMatch[1])
      const body = itemMatch[2].trim()
      const sepIndex = body.indexOf(': ')
      const label = sepIndex === -1 ? body : body.slice(0, sepIndex).trim()
      const detail = sepIndex === -1 ? '' : body.slice(sepIndex + 2).trim()
      items.push({ status, label, detail, fix: null })
      counts[status] += 1
      continue
    }

    const fixMatch = FIX_PATTERN.exec(line)
    if (fixMatch && items.length > 0) {
      const last = items[items.length - 1]
      const fixText = fixMatch[1].trim()
      last.fix = last.fix ? `${last.fix}\n${fixText}` : fixText
      continue
    }

    const trimmed = line.trim()
    if (!trimmed) {
      continue
    }

    if (items.length === 0) {
      summaryLines.push(trimmed)
    } else if (/^\s+/.test(line)) {
      const last = items[items.length - 1]
      if (last.fix) {
        last.fix = `${last.fix}\n${trimmed}`
      } else {
        last.detail = last.detail ? `${last.detail}\n${trimmed}` : trimmed
      }
    }
  }

  const summary = summaryLines.length > 0 ? summaryLines.join(' ') : null
  return { summary, items, counts }
}
