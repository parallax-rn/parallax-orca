import { assert, test } from 'orca/testing'
import { parseDoctorOutput } from './doctor-parser.ts'

test('parses summary, ok/warn/fail lines, and Fix text across iOS, Android, and Expo checks', () => {
  const sample = [
    'Parallax doctor: device tools ready; app tools NOT ready.',
    '[ok] Booted simulator: iPhone 17 Pro (iOS 26.3)',
    '[ok] Android adb: adb 1.0.41',
    '[warn] Booted emulator: no emulator is booted',
    '      Fix: Boot one with the Boot button in the Parallax window, or `emulator -avd <name>`.',
    '[fail] Metro: not reachable at http://localhost:8081: fetch failed.',
    '      Fix: Start Metro (or run `adb reverse tcp:8081 tcp:8081` on an Android emulator).',
    '[warn] Parallax SDK: unknown: Expo network requires @parallax-rn/sdk',
    '      Fix: Add `if (__DEV__) { require(\'@parallax-rn/sdk\').start(); }`.'
  ].join('\n')

  const parsed = parseDoctorOutput(sample)
  assert.equal(parsed.summary, 'Parallax doctor: device tools ready; app tools NOT ready.')
  assert.deepEqual(parsed.counts, { ok: 2, warn: 2, fail: 1, info: 0 })
  assert.equal(parsed.items.length, 5)

  assert.deepEqual(parsed.items[0], {
    status: 'ok',
    label: 'Booted simulator',
    detail: 'iPhone 17 Pro (iOS 26.3)',
    fix: null
  })
  assert.deepEqual(parsed.items[2], {
    status: 'warn',
    label: 'Booted emulator',
    detail: 'no emulator is booted',
    fix: 'Boot one with the Boot button in the Parallax window, or `emulator -avd <name>`.'
  })
  assert.deepEqual(parsed.items[3], {
    status: 'fail',
    label: 'Metro',
    detail: 'not reachable at http://localhost:8081: fetch failed.',
    fix: 'Start Metro (or run `adb reverse tcp:8081 tcp:8081` on an Android emulator).'
  })
})

test('strips ANSI sequences and preserves indented continuation lines', () => {
  const sample = [
    '\x1b[32m[ok]\x1b[0m Android AVDs: 2 AVDs available',
    '\x1b[31m[fail]\x1b[0m App connection: cannot tell',
    '      Fix: Start Metro first.',
    '      Then launch the Expo development build.'
  ].join('\n')

  const parsed = parseDoctorOutput(sample)
  assert.equal(parsed.items.length, 2)
  assert.equal(parsed.items[0].status, 'ok')
  assert.equal(parsed.items[1].fix, 'Start Metro first.\nThen launch the Expo development build.')
})

test('handles empty output gracefully', () => {
  const parsed = parseDoctorOutput('')
  assert.equal(parsed.summary, null)
  assert.deepEqual(parsed.items, [])
  assert.deepEqual(parsed.counts, { ok: 0, warn: 0, fail: 0, info: 0 })
})
