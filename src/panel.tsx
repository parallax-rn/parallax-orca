// Orca components panel for Parallax for React Native.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  CodeView,
  Collapsible,
  EmptyState,
  Heading,
  Image,
  on,
  plugin,
  read,
  Row,
  Select,
  Separator,
  set,
  shell,
  Spinner,
  Stack,
  Text,
  type PanelContext,
  type Tone
} from 'orca'
import type {
  DoctorItem,
  DoctorResult,
  DoctorStatus,
  SetupAgent,
  WorkspaceSnapshot
} from './protocol.ts'

const DOCTOR_REQUEST_TIMEOUT_MS = 60_000
const DOWNLOAD_URL = 'https://parallax-rn.dev/download'

const snapshotAtom = atom<WorkspaceSnapshot | null>(null)
const selectedTerminalAtom = atom<string>('')
const doctorAtom = atom<DoctorResult | null>(null)
const doctorLoadingAtom = atom<boolean>(false)
const doctorErrorAtom = atom<string | null>(null)
const doctorFilterAtom = atom<'all' | 'issues'>('all')
const setupBusyAtom = atom<boolean>(false)
const setupFeedbackAtom = atom<{ tone: Tone; text: string } | null>(null)
const askBusyAtom = atom<boolean>(false)
const askFeedbackAtom = atom<{ tone: Tone; text: string } | null>(null)
const downloadFeedbackAtom = atom<string | null>(null)

function statusTone(status: DoctorStatus): Tone {
  if (status === 'ok') return 'success'
  if (status === 'warn') return 'warning'
  if (status === 'fail') return 'danger'
  return 'neutral'
}

/** One badge for the header: the worst doctor row wins; null until doctor has answered. */
function overallStatus(doctor: DoctorResult | null, loading: boolean): { tone: Tone; text: string } {
  if (loading) return { tone: 'neutral', text: 'Checking' }
  if (!doctor) return { tone: 'neutral', text: 'No check yet' }
  if (doctor.counts.fail > 0 || (doctor.error && doctor.items.length === 0)) {
    return { tone: 'danger', text: doctor.counts.fail > 0 ? `${doctor.counts.fail} failing` : 'Doctor failed' }
  }
  if (doctor.counts.warn > 0) return { tone: 'warning', text: `${doctor.counts.warn} warnings` }
  if (doctor.counts.ok > 0) return { tone: 'success', text: 'All checks ok' }
  return { tone: 'neutral', text: 'No check yet' }
}

async function openDownload(): Promise<void> {
  try {
    await shell.openExternal(DOWNLOAD_URL)
  } catch (err) {
    set(downloadFeedbackAtom, `Could not open the link: ${errorMessage(err)}`)
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

async function refreshContext(): Promise<void> {
  try {
    const snap = await plugin.request('parallax.context')
    set(snapshotAtom, snap)
    const current = read(selectedTerminalAtom)
    const stillValid = snap.targets.some((t) => t.terminalId === current)
    if (!stillValid) {
      set(selectedTerminalAtom, snap.defaultTerminalId ?? '')
    }
  } catch (err) {
    set(askFeedbackAtom, { tone: 'warning', text: `Could not read workspace: ${errorMessage(err)}` })
  }
}

async function runDoctor(): Promise<void> {
  if (read(doctorLoadingAtom)) return
  set(doctorLoadingAtom, true)
  set(doctorErrorAtom, null)
  try {
    const result = await plugin.request('parallax.doctor', undefined, {
      timeoutMs: DOCTOR_REQUEST_TIMEOUT_MS
    })
    set(doctorAtom, result)
  } catch (err) {
    set(doctorErrorAtom, errorMessage(err))
  } finally {
    set(doctorLoadingAtom, false)
  }
}

async function runSetup(agent: SetupAgent): Promise<void> {
  if (read(setupBusyAtom)) return
  set(setupBusyAtom, true)
  set(setupFeedbackAtom, null)
  try {
    const result = await plugin.request('parallax.setup', { agent })
    if (result.ok) {
      set(setupFeedbackAtom, {
        tone: 'success',
        text: `Opened terminal running \`${result.command}\`. Review the diff and answer there.`
      })
    } else {
      set(setupFeedbackAtom, {
        tone: 'danger',
        text: result.error ?? 'Could not open setup terminal.'
      })
    }
  } catch (err) {
    set(setupFeedbackAtom, { tone: 'danger', text: errorMessage(err) })
  } finally {
    set(setupBusyAtom, false)
  }
}

async function askAgent(): Promise<void> {
  if (read(askBusyAtom)) return
  set(askBusyAtom, true)
  set(askFeedbackAtom, null)
  try {
    const terminalId = read(selectedTerminalAtom) || undefined
    const result = await plugin.request('parallax.askAgent', terminalId ? { terminalId } : {})
    if (result.ok) {
      const snap = read(snapshotAtom)
      const target = snap?.targets.find((t) => t.terminalId === result.terminalId)
      const targetName = target ? target.label : 'the agent terminal'
      set(askFeedbackAtom, {
        tone: 'success',
        text: `Prompt inserted into ${targetName}. Review it and press Enter.`
      })
    } else {
      set(askFeedbackAtom, {
        tone: 'warning',
        text: result.error ?? 'Could not insert prompt.'
      })
    }
  } catch (err) {
    set(askFeedbackAtom, { tone: 'danger', text: errorMessage(err) })
  } finally {
    set(askBusyAtom, false)
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    on('workspace.changed', () => {
      void refreshContext()
    }),
    on('agent.status.changed', () => {
      void refreshContext()
    })
  )
  void refreshContext()
  void runDoctor()
}

function DoctorChecklistItem({ item }: { item: DoctorItem }) {
  return (
    <Box
      padding="sm"
      radius="sm"
      border={item.status === 'fail' ? 'danger' : item.status === 'warn' ? 'warning' : true}
      background={item.status === 'fail' ? 'danger' : item.status === 'warn' ? 'warning' : 'card'}
      gap="xs"
    >
      <Row gap="xs" align="center" wrap>
        <Badge tone={statusTone(item.status)}>{item.status}</Badge>
        <Text weight="semibold" size="sm">
          {item.label}
        </Text>
      </Row>
      {item.detail ? <Text size="xs">{item.detail}</Text> : null}
      {item.fix ? (
        <Text size="xs" muted>
          Fix: {item.fix}
        </Text>
      ) : null}
    </Box>
  )
}

export default function Panel() {
  const snap = read(snapshotAtom)
  const selectedTerminal = read(selectedTerminalAtom)
  const doctor = read(doctorAtom)
  const doctorLoading = read(doctorLoadingAtom)
  const doctorError = read(doctorErrorAtom)
  const doctorFilter = read(doctorFilterAtom)
  const setupBusy = read(setupBusyAtom)
  const setupFeedback = read(setupFeedbackAtom)
  const askBusy = read(askBusyAtom)
  const askFeedback = read(askFeedbackAtom)
  const downloadFeedback = read(downloadFeedbackAtom)
  const overall = overallStatus(doctor, doctorLoading)

  const targets = snap?.targets ?? []
  const agentTargets = targets.filter((t) => t.isAgent)
  const needsTargetPicker = targets.length > 1 || (targets.length > 0 && agentTargets.length === 0)
  const activeTarget = targets.find((t) => t.terminalId === selectedTerminal) ?? null

  const issueCount = doctor ? doctor.counts.fail + doctor.counts.warn : 0
  const visibleItems = doctor
    ? doctorFilter === 'issues'
      ? doctor.items.filter((i) => i.status === 'fail' || i.status === 'warn')
      : doctor.items
    : []

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Row justify="between" align="center" wrap>
          <Row gap="sm" align="center">
            <Image src="assets/icon.png" alt="Parallax" size="xs" rounded />
            <Heading level={1}>Parallax</Heading>
            <Badge tone={overall.tone}>{overall.text}</Badge>
          </Row>
          <Button
            icon="refresh"
            size="sm"
            variant="outline"
            disabled={doctorLoading}
            onPress={runDoctor}
          >
            {doctorLoading ? 'Checking...' : 'Run doctor'}
          </Button>
        </Row>
        <Text size="xs" muted>
          {snap?.workspaceName
            ? `Workspace: ${snap.workspaceName}${snap.branch ? ` (${snap.branch})` : ''}`
            : 'No workspace focused'}
        </Text>
      </Stack>

      <Card
        title="Ask the agent"
        description="Inserts a platform-neutral prompt (status, app_errors, app_logs) into the agent terminal without pressing Enter."
      >
        <Stack gap="sm">
          {targets.length === 0 ? (
            <Text size="xs" muted>
              No open terminal in this workspace. Start Claude Code or Codex to insert a prompt.
            </Text>
          ) : needsTargetPicker ? (
            <Select
              label="Target terminal"
              placeholder="Choose a terminal"
              value={selectedTerminal}
              options={targets.map((t) => ({ value: t.terminalId, label: t.label }))}
              onChange={(value) => set(selectedTerminalAtom, value)}
            />
          ) : (
            <Text size="xs" muted>
              Target: {activeTarget ? activeTarget.label : targets[0].label}
            </Text>
          )}
          <Row gap="xs" wrap>
            <Button
              variant="solid"
              size="sm"
              icon="agent"
              disabled={!selectedTerminal || askBusy}
              onPress={askAgent}
            >
              Ask the agent
            </Button>
          </Row>
          {askFeedback ? (
            <Text size="xs" tone={askFeedback.tone}>
              {askFeedback.text}
            </Text>
          ) : null}
        </Stack>
      </Card>

      <Card
        title="Agent setup"
        description="Opens a terminal running @parallax-rn/mcp setup so you can read the diff and answer prompts yourself."
      >
        <Stack gap="sm">
          <Row gap="xs" wrap>
            <Button
              variant="outline"
              size="sm"
              icon="terminal"
              disabled={setupBusy || !snap?.workspaceId}
              onPress={() => runSetup('claude')}
            >
              Setup Claude Code
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon="terminal"
              disabled={setupBusy || !snap?.workspaceId}
              onPress={() => runSetup('codex')}
            >
              Setup Codex
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon="terminal"
              disabled={setupBusy || !snap?.workspaceId}
              onPress={() => runSetup('agy')}
            >
              Setup Antigravity
            </Button>
          </Row>
          {!snap?.workspaceId ? (
            <Text size="xs" muted>
              Focus a workspace to open a setup terminal.
            </Text>
          ) : null}
          {setupFeedback ? (
            <Text size="xs" tone={setupFeedback.tone}>
              {setupFeedback.text}
            </Text>
          ) : null}
        </Stack>
      </Card>

      <Separator />

      <Stack gap="sm">
        <Row justify="between" align="center" wrap>
          <Heading level={2}>Status & Doctor</Heading>
          {doctor && doctor.items.length > 0 ? (
            <Row gap="xs">
              <Badge tone="success">{doctor.counts.ok} ok</Badge>
              {doctor.counts.warn > 0 ? (
                <Badge tone="warning">{doctor.counts.warn} warn</Badge>
              ) : null}
              {doctor.counts.fail > 0 ? (
                <Badge tone="danger">{doctor.counts.fail} fail</Badge>
              ) : null}
            </Row>
          ) : null}
        </Row>

        {doctorLoading && !doctor ? <Spinner label="Running npx -y @parallax-rn/mcp doctor..." /> : null}

        {doctorError ? (
          <Callout tone="danger" title="Could not run doctor">
            {doctorError}
          </Callout>
        ) : null}

        {doctor?.error ? (
          <Callout tone="danger" title="Doctor error">
            {doctor.error}
          </Callout>
        ) : null}

        {doctor?.summary ? (
          <Text size="xs" muted>
            {doctor.summary}
          </Text>
        ) : null}

        {doctor && doctor.items.length > 0 ? (
          <Stack gap="sm">
            {issueCount > 0 ? (
              <Row gap="xs">
                <Button
                  size="xs"
                  variant={doctorFilter === 'all' ? 'solid' : 'ghost'}
                  onPress={() => set(doctorFilterAtom, 'all')}
                >
                  {`All (${doctor.items.length})`}
                </Button>
                <Button
                  size="xs"
                  variant={doctorFilter === 'issues' ? 'solid' : 'ghost'}
                  onPress={() => set(doctorFilterAtom, 'issues')}
                >
                  {`Issues (${issueCount})`}
                </Button>
              </Row>
            ) : null}

            <Stack gap="xs">
              {visibleItems.map((item, index) => (
                <DoctorChecklistItem key={`${index}-${item.label}`} item={item} />
              ))}
            </Stack>

            {doctor.rawOutput ? (
              <Collapsible title="Raw doctor output" defaultOpen={false}>
                <CodeView code={doctor.rawOutput} label="Raw doctor output" wrap maxHeight="md" />
              </Collapsible>
            ) : null}
          </Stack>
        ) : !doctorLoading && !doctorError && !doctor?.error ? (
          <EmptyState
            icon="activity"
            title="No doctor output yet"
            description="Run doctor to check iOS simulator, Android emulator, Metro, and React Native / Expo dev build readiness."
          />
        ) : null}
      </Stack>

      <Card
        title="Parallax desktop app (optional)"
        description="This plugin works without it. The macOS app shows what the agent sees in a window: device screen, logs and errors, component tree."
      >
        <Stack gap="sm">
          <Row gap="xs" wrap>
            <Button variant="outline" size="sm" icon="open-external" onPress={openDownload}>
              Get the Parallax app
            </Button>
          </Row>
          {downloadFeedback ? (
            <Text size="xs" tone="warning">
              {downloadFeedback}
            </Text>
          ) : null}
        </Stack>
      </Card>

      <Text size="xs" muted>
        iOS simulator & Android emulator (phones: see Parallax guide). Bare React Native & Expo dev
        builds (Expo Go not checked).
      </Text>
    </Stack>
  )
}
