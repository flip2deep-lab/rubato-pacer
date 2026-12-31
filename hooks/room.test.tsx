import { describe, expect, mock, test } from 'claude-code/testing'

import type { Aux } from './aux'
import type { Row } from './shape'

const START = Date.UTC(2030, 0, 7, 9)
const MIN = 60_000
const any = (x: unknown) => x as any
type Agent = { id: string; status: string; model?: string }
type World = { agents?: Agent[]; kept?: Record<string, unknown>; others?: number; refused?: boolean; options?: object; limits?: object[] }

/** Beneath the plugin: a clock, a store, agents and the other sessions Claude Code lists. */
async function open($: any, on: any, more: World = {}) {
  const clock = mock.clock(on, { now: START })
  const written: { say?: any } = {}
  on('store.set', { key: /^say$/ }, async (_: any, e: any, next: any) => { written.say = e.value; return next(e) })
  mock.store(on, { ...more.kept })
  const w = { clock, agents: more.agents ?? [], others: more.others, line: '' }
  on('agent.list', () => ({ value: w.agents }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: more.limits ?? [] } }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.status', (_: any, e: any) => { w.line = e.text; return { value: undefined } })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.render', () => ({ type: 'Box', props: {} }) as never)
  on('tool.call', { tool: 'ListAgents' }, () => (more.refused ? { deny: 'no such tool' } : w.others === undefined ? { result: {} } : {
    result: { sections: [{ kind: 'sessions', source: 'peers', total: w.others, rows: [] }] },
  }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(2_000)
  const say = async (args = '') => {
    const out = (await $.command.run({ command: 'rubaduck', args })).text as string
    await clock.advance(2_000)
    return out
  }
  await say()
  return { ...w, w, say, written }
}

const beat = (n: number, still = 0, ago = 0, m = 0) => ({ t: START / MIN - ago, m, n, still, by: [] })
const agents = (n: number, status = 'running', model = 'claude-opus-4-1'): Agent[] =>
  Array.from({ length: n }, (_, i) => ({ id: `a${i}`, status, model }))

const FOOT = { plugin: 'rubaduck', component: 'SessionMode', props: { modes: [] } }
const BAND = (props: object = {}) => ({
  plugin: 'rubaduck', component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 160, scroll: { offset: 0, bodyRows: 20 }, view: {}, ...props },
})

const PERCH = (props: object = {}) => ({
  plugin: 'rubaduck', component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 14, floatColumns: 110, isWorking: false, view: {}, ...props },
})
const ON = { room: { on: true } }

async function draw($: any, site: any, surface = 'desktop', viewport?: object) {
  const ui = await $.ui.mount({ ...site, surface, ...(viewport && { viewport }) })
  const svg = await ui.find({ type: 'Svg' })
  const said = await ui.find({ type: 'Text', text: /sessions \d/ })
  const tree = JSON.stringify(await ui.drawn())
  await ui.unmount()
  return { svg: svg?.props as { source: string; alt: string; width: number; height: number } | undefined, text: said?.text as string | undefined, tree }
}
const first = (svg: string) => svg.split('<g class="f1">')[0]!
const ducks = (svg: string) => [...first(svg).matchAll(/class="d (session|agent) ([^"]+)"/g)].map(x => `${x[1]} ${x[2]}`)
const counted = (svg: string) => ducks(svg).length + Number(/class="plus(\d+)"/.exec(first(svg))?.[1] ?? 0)
/** `sessions` and `all` of the text, and those finished or failed. */
const said = (text: string) => [/sessions (\d+)/, /all (\d+)/, /finished (\d+)/, /failed (\d+)/]
  .reduce((n, x) => n + Number(x.exec(text)?.[1] ?? 0), 0)
/** The ducks handed to the prompt's edge in the app, named as those of a drawing: all of them, not only the ones that fit. */
async function herd($: any): Promise<string[]> {
  const { given } = await stand($)
  return given.props.flock.flatMap((q: any) => [`session ${q.state}`, ...q.agents.map((d: any) => `agent ${d.k} ${d.s}`)])
}
/** The numbers in words, as VS Code has them above its prompt. */
const told = async ($: any) => (await draw($, BAND(), 'vscode')).text!

test('a session and its agents by their ages, the numbers beside them', async ($, on) => {
  await open(any($), on, {
    agents: [
      { id: 'h', status: 'running', model: 'claude-haiku-4-5' }, { id: 's', status: 'waiting', model: 'claude-sonnet-4-5' },
      { id: 'o', status: 'pending', model: 'claude-opus-4-1' }, { id: 'f', status: 'running', model: 'claude-fable-1' },
      { id: 'u', status: 'running', model: 'some-other-model' },
    ],
  })
  expect(await herd(any($))).toEqual(['session work', 'agent haiku working', 'agent sonnet waiting', 'agent opus arrived', 'agent fable working', 'agent sonnet working'])
  const { svg, text } = await draw(any($), BAND(), 'vscode')
  expect(text).toBe('here 5 · all 5 · sessions 1')
  expect(svg!.alt).toBe(text)
})

test('a finished and a failed one stay a minute, a stopped one leaves at once', async ($, on) => {
  const s = await open(any($), on, { agents: agents(3) })
  s.w.agents = [{ id: 'a0', status: 'completed' }, { id: 'a1', status: 'failed' }, { id: 'a2', status: 'killed' }]
  await s.say()
  expect(await herd(any($))).toEqual(['session sleep', 'agent opus done', 'agent opus failed'])
  const now = await told(any($))
  expect(now).toBe('here 0 · all 0 · sessions 1 · finished 1 · failed 1')
  expect((await herd(any($))).length).toBe(said(now))
  // By its own clock, with no look asked for.
  await s.clock.advance(70_000)
  expect(await herd(any($))).toEqual(['session sleep'])
  expect(await told(any($))).toBe('here 0 · all 0 · sessions 1')
})

test('one that had ended before it was seen at work is not drawn', async ($, on) => {
  await open(any($), on, { agents: [{ id: 'old', status: 'completed' }] })
  expect(await herd(any($))).toEqual(['session sleep'])
})

test('other sessions: ordinary ducks, asleep with nobody, pale when unseen', async ($, on) => {
  await open(any($), on, {
    agents: agents(1), others: 4,
    kept: { 's:busy': beat(1, 1), 's:quiet': beat(0), 's:talks': beat(0, 0, 0, 1), 's:old': beat(2, 0, 20) },
  })
  const { svg, text } = await draw(any($), BAND(), 'vscode')
  expect(text).toBe('here 1 · all 3 · sessions 5 · unseen 1')
  expect(ducks(svg!.source)).toEqual([
    'session work', 'agent opus working', 'session work', 'agent sonnet working', 'agent sonnet waiting',
    'session sleep', 'session work', 'session unseen',
  ])
  expect(await herd(any($))).toEqual(ducks(svg!.source))
  expect(counted(svg!.source)).toBe(said(text!))
})

// 3-Н-1: one rule of freshness for the text and the ducks.
for (const [name, ago] of [['late', 5], ['of the future', -60]] as const) {
  test(`a mark ${name} is a pale duck, and its agents are nobody else's`, async ($, on) => {
    // By its key the old one comes first.
    await open(any($), on, { others: 2, options: {}, kept: { 's:a': beat(2, 0, ago), 's:b': beat(1) } })
    expect(await told(any($))).toBe('here 0 · all 1 · sessions 3 · unseen 1')
    expect(await herd(any($))).toEqual(['session sleep', 'session work', 'agent sonnet working', 'session unseen'])
  })
}

test('unseen 1: one pale duck', async ($, on) => {
  await open(any($), on, { others: 1 })
  expect(await told(any($))).toBe('here 0 · all 0 · sessions 2 · unseen 1')
  expect(await herd(any($))).toEqual(['session sleep', 'session unseen'])
})

// With no list from Claude Code an old mark is still a session: counted among them, and drawn.
for (const [name, refused] of [['is refused', true], ['answers in another shape', false]] as const) {
  test(`ListAgents ${name}: the unseen one is among the sessions and the ducks`, async ($, on) => {
    await open(any($), on, { refused, agents: agents(1), kept: { 's:fresh': beat(0), 's:old': beat(2, 0, 20) } })
    const text = await told(any($))
    expect(text).toBe('here 1 · all 1 · sessions 3 · unseen 1')
    expect(await herd(any($))).toEqual(['session work', 'agent opus working', 'session sleep', 'session unseen'])
    expect((await herd(any($))).length).toBe(said(text))
  })
}

describe('the ducks are as many as the text says', () => {
  for (const sessions of [1, 3, 9]) {
    for (const n of [0, 1, 7, 20]) {
      test(`${sessions} sessions, ${n} agents`, async ($, on) => {
        // Half of the agents here, the rest with the second session.
        const here = sessions === 1 ? n : Math.ceil(n / 2)
        const kept = Object.fromEntries(Array.from({ length: sessions - 1 }, (_, i) => [`s:p${i}`, beat(i === 0 ? n - here : 0)]))
        await open(any($), on, { agents: agents(here), kept, others: sessions - 1 })
        expect(await told(any($))).toBe(`here ${here} · all ${n} · sessions ${sessions}`)
        expect((await herd(any($))).length).toBe(sessions + n)
        const band = await draw(any($), BAND(), 'vscode')
        if (n === 0) expect(band.svg).toBe(undefined)
        else {
          expect(counted(band.svg!.source)).toBe(sessions + n)
          expect(ducks(band.svg!.source).length).toBe(Math.min(12, sessions + n))
          expect(band.svg!.source.length).toBeLessThan(131_072)
        }
      })
    }
  }
})

test('the terminal gets text and no Svg, VS Code the room with the text, mobile and others text', async ($, on) => {
  const s = await open(any($), on, { agents: agents(2), kept: ON })
  expect(s.w.line).toContain('here 2 · all 2 · sessions 1')
  const term = await draw(any($), FOOT, 'terminal')
  expect(term.tree).not.toContain('Svg')
  // The status line says it there; the footer adds nothing.
  expect(term.text).toBe(undefined)
  // VS Code has no status line: the footer's words are as they were.
  expect((await draw(any($), FOOT, 'vscode')).text).toBe('here 2 · all 2 · sessions 1')
  expect((await draw(any($), BAND(), 'terminal')).tree).not.toContain('Svg')
  const code = await draw(any($), BAND(), 'vscode')
  expect(code.svg!.height).toBe(20)
  expect(code.svg!.alt).toBe('here 2 · all 2 · sessions 1')
  expect(code.text).toBe('here 2 · all 2 · sessions 1')
  const phone = await draw(any($), BAND(), 'mobile')
  expect(phone.svg).toBe(undefined)
  expect(phone.text).toBe('here 2 · all 2 · sessions 1')
})

test('in VS Code a narrow window has no room, a narrower one than the room a lower one', async ($, on) => {
  await open(any($), on, { agents: agents(12), kept: ON })
  const narrow = await draw(any($), BAND({ bodyColumns: 40 }), 'vscode')
  expect(narrow.svg).toBe(undefined)
  expect(narrow.text).toBe('here 12 · all 12 · sessions 1')
  const low = (await draw(any($), BAND({ bodyColumns: 50 }), 'vscode')).svg!
  expect(low.width).toBeLessThan(351)
  expect(low.height).toBeLessThan(20)
})

/** What stands on the prompt's edge: the ducks handed over, the squares drawn, and the tree the plugin answered. */
async function stand($: any, props: object = {}, surface = 'desktop') {
  const ui = await $.ui.mount({ ...PERCH(props), surface })
  const client = await ui.find({ type: 'Client' })
  const tree = JSON.stringify(await ui.drawn())
  const squares = client ? await ui.findAll({ type: 'Box', in: 'ducks' }) : []
  await ui.unmount()
  return { given: client?.props as any, tree, squares: squares.filter((x: any) => x.props.backgroundColor).map((x: any) => x.props) }
}

// The owner's words: no strip and no ground of its own, they stand on the line.
test('in the desktop app the ducks stand on the edge of the prompt, with no strip and no ground', async ($, on) => {
  // Nothing in the store: this is how it begins.
  await open(any($), on, { agents: agents(2), others: 1, kept: { room: undefined, 's:other': beat(0) } })
  const { given, tree, squares } = await stand(any($))
  expect(given.props.flock.map((q: any) => [q.state, q.agents.length])).toEqual([['work', 2], ['sleep', 0]])
  expect(given.props.most).toBe(4)
  expect(tree).toContain('"anchor":"above"')
  expect(tree).not.toContain('border')
  expect(squares.length).toBeGreaterThan(50)
  // 36 px of 16 px rows: lower than the prompt, 48 px. The feet are on its edge, and all of it is inside.
  expect(given.height).toBe(2.25)
  expect(Math.abs(Math.max(...squares.map((q: any) => q.top + q.height)) - 2.25)).toBeLessThan(0.01)
  for (const q of squares) {
    expect(q.top).toBeGreaterThanOrEqual(0)
    expect(q.left).toBeGreaterThanOrEqual(0)
    expect(q.left + q.width).toBeLessThanOrEqual(given.width + 0.01)
  }
  // Nothing above the prompt, and nothing at the bottom.
  expect((await draw(any($), BAND())).tree).not.toContain('sessions')
  expect((await draw(any($), FOOT)).tree).not.toContain('sessions')
})

test('alone and with no agents, one duck sleeps on the prompt', async ($, on) => {
  await open(any($), on, { kept: ON })
  expect((await stand(any($))).given.props.flock).toEqual([{ state: 'sleep', agents: [] }])
})

test('the widest crowd is a tree the app still draws', async ($, on) => {
  const kept = { ...ON, ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`s:p${i}`, beat(4)])) }
  await open(any($), on, { agents: agents(12, 'waiting', 'claude-fable-1'), others: 6, kept })
  const ui = await any($).ui.mount({ ...PERCH({ floatColumns: 300 }), surface: 'desktop' })
  // Past 100,000 characters an app draws nothing.
  expect(JSON.stringify(await ui.drawn({ in: 'ducks' })).length).toBeLessThan(100_000)
  await ui.unmount()
})

test('fewer ducks stand on a narrower prompt, none where there is no room over it', async ($, on) => {
  await open(any($), on, { agents: agents(20), kept: ON })
  const wide = (await stand(any($))).given
  expect(wide.width).toBeLessThanOrEqual(94)
  const narrow = (await stand(any($), { floatColumns: 50 })).given
  expect(narrow.props.most).toBeLessThan(wide.props.most)
  expect(narrow.width).toBeLessThanOrEqual(44)
  // The free place on the right is as wide on the left.
  expect((await stand(any($), { floatColumns: 110, maxColumns: 30 })).given.width).toBeLessThanOrEqual(44)
  expect((await stand(any($), { floatColumns: 10 })).given).toBe(undefined)
  expect((await stand(any($), { floatRows: 2 })).given).toBe(undefined)
  expect((await stand(any($), {}, 'terminal')).given).toBe(undefined)
})

test('they move, but not for one who asked for less motion or looks elsewhere', async ($, on) => {
  await open(any($), on, { agents: agents(1), kept: ON })
  const ui = await any($).ui.mount({ ...PERCH(), surface: 'desktop' })
  const now = async () => JSON.stringify(await ui.findAll({ type: 'Box', in: 'ducks' }))
  const one = await now()
  await ui.advance(400)
  const two = await now()
  expect(two).not.toBe(one)
  await ui.advance(400)
  expect(await now()).toBe(one)
  await ui.setMotionReduced(true)
  await ui.advance(2_000)
  expect(await now()).toBe(one)
  await ui.setMotionReduced(false)
  await ui.setWindowFocused(false)
  await ui.advance(2_000)
  expect(await now()).toBe(one)
  await ui.unmount()
})

for (const on_ of [true, false]) {
  test(`in the app nothing of the plugin stands at the bottom, with the room ${on_ ? 'on' : 'off'}; another's stays`, async ($, on) => {
    on('ui.render', { component: 'SessionMode' }, (inner: any, e: any) => {
      const { Text } = inner.ui.resolve(e)
      return <Text>of another plugin</Text>
    })
    // More ducks than any strip had places: no «+N» either.
    await open(any($), on, { agents: agents(8), others: 3, kept: { room: { on: on_ } } })
    const foot = await draw(any($), FOOT)
    expect(foot.svg).toBe(undefined)
    expect(foot.tree).toContain('of another plugin')
    expect(foot.tree).not.toContain('sessions')
    expect(foot.tree).not.toContain('here')
    expect(foot.tree).not.toContain('+')
  })
}

const FIVE = [{ kind: 'five_hour', percentUsed: 10, resetsAt: new Date(START + 180 * MIN).toISOString() }]

test('once the app has drawn there is no status line either; a script still reads its line', async ($, on) => {
  const s = await open(any($), on, { agents: agents(2), limits: FIVE, kept: { cfg: { mode: 'manual' } } })
  expect(s.w.line).toContain('here 2')
  await draw(any($), FOOT)
  expect(s.w.line).toBe(undefined)
  s.w.agents = agents(3)
  await s.say()
  expect(s.w.line).toBe(undefined)
  expect(s.written.say.line).toContain('here 3')
})

test('a terminal that draws the session keeps its status line, though the app draws it too', async ($, on) => {
  const s = await open(any($), on, { agents: agents(2) })
  await draw(any($), FOOT)
  await draw(any($), FOOT, 'terminal')
  await s.say()
  expect(s.w.line).toContain('here 2')
})

// СТ-13 of the plan: the terminal was closed, and the line stayed in the app till a reload.
test('a terminal that left the session takes the status line with it; an idle one keeps it', async ($, on) => {
  let surfaces: ('terminal' | 'desktop')[] = ['terminal', 'desktop']
  on('session.surfaces', () => ({ value: surfaces }))
  const s = await open(any($), on, { agents: agents(2) })
  await draw(any($), FOOT)
  await draw(any($), FOOT, 'terminal')
  await s.say()
  // Idle for half an hour: nothing draws the terminal anew, and its line stays.
  for (let i = 0; i < 30; i++) {
    await s.clock.advance(MIN)
    expect(s.w.line).toContain('here 2')
  }
  surfaces = ['desktop']
  await s.say()
  expect(s.w.line).toBe(undefined)
  surfaces = ['terminal', 'desktop']
  await draw(any($), FOOT, 'terminal')
  await s.say()
  expect(s.w.line).toContain('here 2')
})

test('a survey or a question above the prompt is more important than the room', async ($, on) => {
  const s = await open(any($), on, { agents: agents(2), kept: ON })
  expect((await draw(any($), BAND({ hasSurvey: true }), 'vscode')).svg).toBe(undefined)
  expect((await draw(any($), BAND(), 'vscode')).svg).toBeDefined()
  await any($).session.state({ status: 'waiting' })
  await s.clock.advance(2_000)
  expect((await draw(any($), BAND(), 'vscode')).svg).toBe(undefined)
  await any($).session.state({ status: 'running' })
  await s.clock.advance(2_000)
  expect((await draw(any($), BAND(), 'vscode')).svg).toBeDefined()
})

test('the offer of auto above the prompt stands alone', async ($, on) => {
  const R = (i: number) => 1_000_000 + i * 300
  const rows: Row[] = [0, 1, 2].map(i => [R(i), 80, 40, 5, 0, 0, 3, 9, 5, 1, 0, 92, 0, 0, 0, 0, 0, 0, 0, 300, 2, 0] as any)
  const aux: Aux[] = [0, 1, 2].map(i => [R(i), -1, -1, 80, 80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, R(i) - 300])
  await open(any($), on, { agents: agents(2), kept: { ...ON, hist: { rows, weeks: [], resets: [] }, aux } })
  const ui = await any($).ui.mount({ ...BAND(), surface: 'vscode' })
  expect(await ui.find({ key: 'trust-yes' })).toBeDefined()
  expect(await ui.find({ type: 'Svg' })).toBe(undefined)
  await ui.press({ key: 'trust-no' })
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})

test('what another plugin has beside the prompt stays there with the ducks', async ($, on) => {
  on('ui.render', { component: 'BesidePrompt' }, (inner: any, e: any) => {
    const { Text } = inner.ui.resolve(e)
    return <Text>of another plugin</Text>
  })
  await open(any($), on, { agents: agents(2), kept: ON })
  const { given, tree } = await stand(any($))
  expect(given).toBeDefined()
  expect(tree).toContain('of another plugin')
  expect(tree.indexOf('"anchor":"above"') < tree.indexOf('of another plugin')).toBe(true)
})

test('/rubaduck room off takes the ducks away; it is remembered, on brings them back', async ($, on) => {
  const s = await open(any($), on, { agents: agents(2), kept: ON })
  expect(await s.say('room off')).toBe('Ducks over the prompt: off. Back: /rubaduck room on')
  expect((await stand(any($))).given).toBe(undefined)
  expect((await draw(any($), FOOT)).svg).toBe(undefined)
  // A later look reads it again.
  s.w.agents = agents(3)
  await s.say()
  expect((await stand(any($))).given).toBe(undefined)
  await s.say('room on')
  expect((await stand(any($))).given).toBeDefined()
  expect(await s.say('room')).toContain('Usage:')
})

test('the choice kept in the store holds from the first look', async ($, on) => {
  await open(any($), on, { agents: agents(2), kept: { room: { on: false } } })
  expect((await stand(any($))).given).toBe(undefined)
})

for (const mode of ['log', 'manual', 'auto']) {
  test(`the status line stands in ${mode}`, async ($, on) => {
    const s = await open(any($), on, { agents: agents(2), kept: { cfg: { mode } } })
    expect(s.w.line).toContain('here 2 · all 2 · sessions 1')
    await s.say('log')
    expect(s.w.line).toContain('here 2')
  })
}

test('/rubaduck forget takes the ducks away', async ($, on) => {
  const s = await open(any($), on, { agents: agents(2) })
  await s.say('forget')
  expect((await draw(any($), FOOT, 'vscode')).text).toBe(undefined)
  await s.say('room on')
  expect((await stand(any($))).given).toBe(undefined)
})

test('a drawing that fails leaves the text standing', async ($, on) => {
  // What is kept for the drawing is made unreadable to it.
  on('state.get', { key: /herd/ }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    const kept = ran?.value?.value
    const flock = kept?.value?.flock
    if (flock) {
      const broken = flock.map((q: any) => ({ ...q, agents: q.agents.map(() => ({ k: 'nobody', s: 'working' })) }))
      return { ...ran, value: { ...ran.value, value: { ...kept, value: { ...kept.value, flock: broken } } } }
    }
    return ran
  })
  await open(any($), on, { agents: agents(2) })
  const band = await draw(any($), BAND(), 'vscode')
  expect(band.svg).toBe(undefined)
  expect(band.text).toBe('here 2 · all 2 · sessions 1')
  expect((await stand(any($))).given).toBe(undefined)
  expect((await draw(any($), FOOT, 'vscode')).text).toBe('here 2 · all 2 · sessions 1')
})
