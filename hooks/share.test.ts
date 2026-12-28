import { expect, mock, test } from 'claude-code/testing'
import type { Aux } from './aux'
import { prices } from './pace'
import { report } from './report'
import { share } from './share'
import { EARLY, MIXED, MODES, QUIET, STALE, WEEK } from './shape'
import type { Hist, Row } from './shape'
import { LANGS, words } from './words'

const T = 3000 * WEEK
type More = {
  mode?: number; used?: number; idle?: number; marks?: number; goal?: number; off?: number; f?: number
  did?: number[]; watched?: number; models?: number[]; H?: number; A?: number
}
const row = (i: number, x: More = {}): Row => [
  T + i * 300, x.used ?? 80, 30, 4, x.mode ?? 0, x.idle ?? 0, x.H ?? 5, x.A ?? 10, 3, 1, x.marks ?? 0, x.goal ?? 92, x.off ?? 0,
  x.f ?? 0, 0, ...(x.did ?? [0, 0, 0, 0]), x.watched ?? 300, 0, 0,
  2000, 2001355, 4, -1, -1, -1, -1, ...(x.models ?? [10506, 2, 8]),
] as unknown as Row
const aux = (i: number, early = 0, from?: number): Aux => [
  T + i * 300, -1, 77, 81, 84, 100, 20, 12, 2, 1, 1, 0, 0, 0, 0, 2 | early, ...(from === undefined ? [] : [from]),
] as unknown as Aux
const hist = (rows: Row[], weeks: Hist['weeks'] = []): Hist => ({ rows, weeks, resets: [[T + 9000, 41]] })
const SET = { target: 92, agents: 5, week: 98 }
const STAMP = [2000, 2001358, 4]
const CAL = { r: T, b0: 2, s: [1, 1, 8, 2, 16] as [number, number, number, number, number] }
const told = (h: unknown, more: object = {}) => share({ hist: h, aux: [], cal: CAL, mode: 'log', set: SET, stamp: STAMP, ...more })

/** The table as a program reads it. */
function table(text: string): Record<string, string>[] {
  const lines = text.split('\n')
  const at = lines.findIndex(x => x.startsWith('n mode '))
  const names = lines[at]!.split(' ')
  return lines.slice(at + 1).map(l => {
    const cells = l.split(' ')
    expect(cells.length).toBe(names.length)
    return Object.fromEntries(names.map((k, i) => [k, cells[i]!]))
  })
}

test('the head and a row, told whole', () => {
  const text = told(hist([row(0, { idle: 7, off: 4, f: 10, used: 100 })], [[2990, 10, 700, 50]]), { aux: [aux(0)] })
  const lines = text.split('\n')
  expect(lines[0]).toBe('rubaduck-share 1')
  expect(lines).toContain('rubaduck 0.2.0 | claude-code 2.1.358 | os linux')
  expect(lines).toContain('mode log | target 92 | agents 5 | week-stop 98')
  expect(lines).toContain('windows recorded 11, shown 1, oldest first')
  expect(table(text)).toEqual([{
    n: '1', mode: 'log', used: '100', goal: '92', idle: '7', 'week+': '4', f4: '-', f3: '77', f2: '81', f1: '84', miss: '4',
    queued: '0', started: '0', never: '0', turns: '0', stood: '12', rung: '2', why: '2', marks: '0', watched: '300', tests: '-',
    hours: 'O5.6:2/8,?:3/2',
  }])
})
test('the system in one word, and what cannot be had is left out', () => {
  for (const [s, word] of [[1, 'mac'], [2, 'windows'], [3, 'linux'], [4, 'linux']] as const) {
    expect(told(undefined, { stamp: [2000, 2001358, s] })).toContain(`| os ${word}`)
  }
  const none = told(undefined, { stamp: [0, 0, 0], set: {}, mode: 'x', cal: undefined })
  expect(none).toContain('rubaduck - | claude-code - | os -')
  expect(none).toContain('mode - | target - | agents - | week-stop -')
  expect(none).toContain('conversation - | agent -')
})
test('an empty store says so and has no rows', () => {
  for (const h of [undefined, null, {}, hist([])]) {
    const text = told(h, { cal: undefined })
    expect(text).toContain('windows recorded 0, shown 0')
    expect(table(text)).toEqual([])
  }
})

const TRAPS: unknown[] = [
  '/home/alice/secret-project', 'C:\\Users\\bob', 'alice@example.com', 'Alice Smith', '2030-01-07T09:00:00Z', 30123456, -30123456,
  Number.NaN, { path: '/tmp/x', t: 30123456 }, ['s:0f3a9c11', 30123456], null, true,
]
const LEAKS = /alice|bob|secret|example|Users|Smith|2030|30123|3024|s:0f|\/tmp|\[object|NaN|Infinity|undefined|null|true/i
function clean(text: string): void {
  expect(text).not.toMatch(LEAKS)
  // No minute of the epoch, no id and no long number of any kind.
  expect(text).not.toMatch(/\d{5,}/)
}

test('nothing put into any field of the store comes out', () => {
  const base = row(1, { marks: EARLY, f: 10, off: 3 })
  const full = [...base, 45]
  for (const trap of TRAPS) {
    for (let i = 0; i < full.length; i++) {
      const bad = full.map((x, j) => (j === i ? trap : x))
      clean(told(hist([bad as unknown as Row]), { aux: [aux(1, 1, T)] }))
    }
    const e = aux(1) as unknown[]
    for (let i = 0; i <= 16; i++) {
      const bad = [...e, T]
      bad[i] = trap
      clean(told(hist([row(1)]), { aux: [bad] }))
    }
    // Longer rows and entries, unknown keys, and the wrong kind of thing everywhere.
    clean(told(hist([[...full, trap, trap, trap] as unknown as Row]), { aux: [[...e, trap, trap]] }))
    clean(told({ ...hist([row(1)]), rows: [row(1), trap], weeks: [trap, [1, trap, 1, 1]], resets: trap, user: trap, extra: { a: trap } }))
    clean(told(trap, { aux: trap, cal: trap }))
    clean(told(hist([row(1)]), { cal: { ...CAL, r: trap, user: trap } }))
    clean(told(hist([row(1)]), { cal: { ...CAL, b0: trap, s: [trap, trap, trap, trap, trap] } }))
    clean(told(hist([row(1)]), { mode: trap, set: { target: trap, agents: trap, week: trap, user: trap }, stamp: [trap, trap, trap, trap] }))
  }
})

test('one window and a hundred: the last 40, numbered from one, within 6 KB', () => {
  expect(table(told(hist([row(0)]))).map(x => x.n)).toEqual(['1'])
  // The longest rows there can be: every number wide, five kinds of hours.
  const wide = (i: number) => {
    const x = row(i, {
      mode: 2, used: 100.25, idle: 299, marks: STALE | QUIET, goal: 91.25, off: -88.25, f: 77.25, did: [99, 99, 99, 99],
      watched: 299, H: 99.25, A: 299.25, models: [40501, 12.25, 48.25, 20501, 12.25, 48.25, 30401, 12.25, 48.25, 90000, 12.25, 48.25],
    })
    return [...x, 299] as unknown as Row
  }
  const many = Array.from({ length: 100 }, (_, i) => wide(i))
  const text = told(hist(many), { aux: many.map((_, i) => aux(i)) })
  expect(text.length).toBeLessThanOrEqual(6144)
  const rows = table(text)
  expect(rows.map(x => x.n)).toEqual(rows.map((_, i) => String(i + 1)))
  expect(rows.length).toBeGreaterThan(30)
  expect(text).toContain(`windows recorded 100, shown ${rows.length}`)
  // An ordinary hundred is shown with all 40, and they are the last ones.
  const usual = table(told(hist(Array.from({ length: 100 }, (_, i) => row(i, { used: i / 2 }))), { aux: many.map((_, i) => aux(i)) }))
  expect(usual.length).toBe(40)
  expect([usual[0]!.used, usual.at(-1)!.used]).toEqual(['30', '49.5'])
})

test('a window saved by 0.2.0 has no aux: its columns stay empty', () => {
  const [x] = table(told(hist([row(0).slice(0, 22) as unknown as Row]), { aux: undefined }))
  expect([x!.f4, x!.f1, x!.stood, x!.rung, x!.why]).toEqual(['-', '-', '-', '-', '-'])
  expect([x!.used, x!.hours]).toEqual(['80', '?:5/10'])
})
test('windows closed early under one reset each take their own aux', () => {
  const r = T + 300
  const a = (from: number, stood: number) => Object.assign([...aux(1, 1, from)], { 7: stood })
  const rows = [row(1, { marks: EARLY, watched: 250 }), row(1, { marks: EARLY, watched: 40 }), row(1)]
  const got = table(told(hist(rows), { aux: [a(r - 40, 2), a(r - 250, 1), aux(1)] }))
  expect(got.map(x => x.stood)).toEqual(['1', '2', '12'])
})

test('the numbers are those of /rubaduck report on the same records', () => {
  const rows = [
    row(0, { used: 100, idle: 25, off: 4, f: 10 }),
    row(1, { used: 80, off: -2, f: 10, models: [10506, 1, 4, 0, 0, 1] }),
    row(2, { used: 87.5, models: [20500, 1, 6, 90000, 0.25, 1.5] }),
    row(3, { mode: 2, used: 90, did: [3, 2, 1, 1] }),
    row(4, { mode: 2, used: 90, did: [1, 1, 0, 0] }),
    row(5, { mode: MIXED, used: 61 }),
    [...row(6, { used: 50 }), 45] as unknown as Row,
    row(7, { used: 10, marks: EARLY }),
  ]
  const en = words('en')
  const said = report(hist(rows), 'auto', en, CAL)
  const got = table(told(hist(rows)))
  const sum = (of: Record<string, string>[], k: string) => of.reduce((s, x) => s + (x[k] === '-' ? 0 : Number(x[k])), 0)
  const fair = (x: Record<string, string>) => (Number(x.marks) & (EARLY | QUIET | STALE)) === 0 && Number(x.watched) >= 240
  for (const mode of ['log', 'auto', 'mixed']) {
    const all = got.filter(x => x.mode === mode)
    const of = all.filter(fair)
    expect(said).toContain(`${mode}: ${of.length} ${of.length === 1 ? 'window' : 'windows'}`)
    if (of.length >= 3) {
      const out = of.filter(x => Number(x.idle) > 0 || Number(x.used) >= 100)
      expect(said).toContain(`${Math.round(sum(of, 'used') / of.length)}% used on average; ${out.length} ran out, ${sum(out, 'idle')} min idle`)
      const miss = of.filter(x => x.miss !== '-')
      expect(said).toContain(`off by ${(miss.reduce((s, x) => s + Math.abs(Number(x.miss)), 0) / miss.length).toFixed(1)} points (${miss.length} windows)`)
    }
    if (mode === 'auto') expect(said).toContain(`queued ${sum(all, 'queued')}, started ${sum(all, 'started')}, never started ${sum(all, 'never')}, own turns ${sum(all, 'turns')}`)
    // Agent-hours by model, as the report names them.
    const by = new Map<string, number>()
    for (const x of of) {
      for (const q of x.hours!.split(',')) {
        const [name, h] = q.split(':') as [string, string]
        by.set(name, (by.get(name) ?? 0) + Number(h.split('/')[1]))
      }
    }
    const full: Record<string, string> = { 'O5.6': 'Opus 5.6', S5: 'Sonnet 5', x: 'other', '?': 'not recorded' }
    const line = [...by].filter(q => q[1] >= 0.5).sort((a, b) => b[1] - a[1]).map(q => `${full[q[0]]} ${Math.round(q[1])}`).join(', ')
    expect(said).toContain(`agent-hours: ${line}`)
  }
  const latest = said.split('\n')[said.split('\n').indexOf(en.latest) + 1]!.replace(/ \([^)]*\)/g, '')
  expect(latest).toBe(got.map(x => `${Math.round(Number(x.used))}%${Number(x.marks) & 7 ? '*' : ''}`).join(', '))
  expect(said).toContain(`${sum(got, 'tests')} min`)
  const { b, c } = prices(CAL)
  expect(told(hist(rows))).toContain(`conversation ${b.toFixed(1)} | agent ${c.toFixed(1)}`)
  expect(said).toContain(`≈${b.toFixed(1)}%`)
  expect(MODES.length).toBe(3)
})

test('each language has its own words for it, and help names it', () => {
  const all = LANGS.map(words)
  for (const k of ['shareNote', 'shareSaved', 'shareExists', 'shareFailed'] as const) {
    expect(new Set(all.map(w => w[k])).size).toBe(3)
    for (const w of all) expect(w[k]).not.toContain('\n')
  }
  for (const w of all) expect(w.help).toContain('share')
})

const START = Date.UTC(2030, 0, 7, 9)
function world(on: any, kept: Record<string, unknown>) {
  mock.clock(on, { now: START })
  mock.store(on, kept)
  const w = { files: new Map<string, string>(), turns: 0, broken: false }
  on('fs.read', () => ({ value: '{"version":"0.3.0"}' }))
  on('fs.write', (_: any, e: any) => {
    if (w.broken) throw new Error('EACCES /home/alice')
    // As the engine: with a version, only while the file stands at it.
    if (e.ifVersion !== undefined && e.ifVersion !== (w.files.has(e.path) ? 1 : 0)) return { value: { isSet: false, version: 1 } }
    w.files.set(e.path, e.text)
    return { value: { isSet: true, version: 1 } }
  })
  on('session.version', () => ({ value: { version: '2.1.358', base: '2.1.358' } }))
  on('session.info', () => ({ value: { transcriptPath: '/home/alice/t.jsonl', platform: 'linux' } }))
  on('session.cwd', () => ({ value: '/home/alice/proj' }))
  on('env.get', (_: any, e: any) => ({ value: e.name === 'HOME' ? '/home/alice' : undefined }))
  const dirs = ['/home/alice', '/home/alice/proj', '/home/alice/proj/out', '/ro']
  on('fs.stat', (_: any, e: any) => {
    if (!dirs.includes(e.path)) throw new Error('ENOENT')
    return { value: { kind: 'dir', size: 0, mtimeMs: 0 } }
  })
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: [] } }))
  on('agent.list', () => ({ value: [] }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('prompt.submit', (_: any, e: any) => { w.turns++; return { text: e.text } })
  on('model.complete', () => { w.turns++; return { value: undefined } })
  return w
}

test('/rubaduck share tells the person the text whole, out of the model’s reach, and sends nothing', async ($, on) => {
  const now = START / 60_000
  const past = row(0)
  past[0] = now - 600
  const w = world(on, { hist: hist([past]), cal: CAL, cfg: { mode: 'manual', until: 30123456 }, lost: 'alice@example.com' })
  const got = await ($ as any).command.run({ command: 'rubaduck', args: 'share' })
  expect(got.isTextDisplayOnly).toBe(true)
  const [note, gap, head] = got.text.split('\n')
  expect([note, gap, head]).toEqual([words('en').shareNote, '', 'rubaduck-share 1'])
  expect(got.text).toContain('rubaduck 0.3.0 | claude-code 2.1.358 | os linux')
  expect(got.text).toContain('mode manual')
  expect(table(got.text).length).toBe(1)
  clean(got.text)
  expect([w.files.size, w.turns]).toEqual([0, 0])
})
test('/rubaduck share <file> writes the same text where the person says, and never over a file', async ($, on) => {
  const w = world(on, { hist: hist([]) })
  const run = async (args: string) => (await ($ as any).command.run({ command: 'rubaduck', args })).text as string
  const first = await run('share out/my numbers.txt')
  const file = w.files.get('/home/alice/proj/out/my numbers.txt')!
  expect(first.split('\n')[1]).toBe(words('en').shareSaved)
  expect(first.endsWith(file.trimEnd())).toBe(true)
  expect(file.startsWith('rubaduck-share 1\n')).toBe(true)
  clean(file)
  expect((await run('share out/my numbers.txt')).split('\n')[1]).toBe(words('en').shareExists)
  w.broken = true
  const failed = await run('share /ro/x')
  expect(failed.split('\n')[1]).toBe(words('en').shareFailed)
  clean(failed)
})

// 3-Н-3: a path as a person writes it.
for (const [said, file] of [['"/home/alice/r.txt"', '/home/alice/r.txt'], ["'out/my r.txt'", '/home/alice/proj/out/my r.txt'], ['~/r.txt', '/home/alice/r.txt'], ['"~/r.txt"', '/home/alice/r.txt']] as const) {
  test(`/rubaduck share ${said} writes to ${file}`, async ($, on) => {
    const w = world(on, { hist: hist([]) })
    const got = (await ($ as any).command.run({ command: 'rubaduck', args: `share ${said}` })).text as string
    expect([[...w.files.keys()], got.split('\n')[1]]).toEqual([[file], words('en').shareSaved])
  })
}
for (const [said, why] of [['nowhere/r.txt', 'shareNoDir'], ['"r.txt', 'shareOdd'], ['~bob/r.txt', 'shareOdd'], ['out/', 'shareOdd']] as const) {
  test(`/rubaduck share ${said} writes nothing and says so`, async ($, on) => {
    const w = world(on, { hist: hist([]) })
    const got = (await ($ as any).command.run({ command: 'rubaduck', args: `share ${said}` })).text as string
    expect([w.files.size, got.split('\n')[1]]).toEqual([0, words('en')[why]])
  })
}
