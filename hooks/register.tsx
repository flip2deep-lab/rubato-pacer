import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Me } from '../types'
import { bars, columns } from './chart'
import { reading, record, recordWeek, rowOf, step } from './journal'
import type { Crew } from './journal'
import { goal, learn, plain } from './pace'
import { HEARTBEAT, MODES, SILENT, TARGET, isBeat, isCal, isHist, isWin } from './shape'
import type { Limit, Mode } from './shape'
import { load, swap } from './store'
import { status } from './text'

const me = atom({ plugin: 'rubato', key: 'me' } as const, { id: '', busy: false } as Me, { shape: 'me-1' })

type Cfg = { mode: Mode }
const isCfg = (x: unknown): x is Cfg => typeof x === 'object' && x !== null && MODES.includes((x as Cfg).mode)
const STOP = 98
const isId = (key: string) => key.startsWith('s:')

/** Agents of workflows, which `$.agent.list()` leaves out. */
const flows = new Set<string>()
let waiting = false
let off = false
let sent = { t: 0, m: -1, n: -1 }
let poked = false
let tail: Promise<unknown> = Promise.resolve()

const minutes = async ($: EngineInterface) => (await $.clock.now()) / 60_000
const mode = async ($: EngineInterface): Promise<Mode> => (await load($, 'cfg', isCfg))?.mode ?? 'log'

async function mine($: EngineInterface): Promise<{ m: number; n: number }> {
  const list = await $.agent.list()
  return {
    m: (await read($, me)).busy && !waiting ? 1 : 0,
    n: list.filter(x => x.status === 'running').length + flows.size,
  }
}

/** Says this session is alive, and adds up the ones that are. */
async function crew($: EngineInterface, now: number, own: { m: number; n: number }): Promise<Crew> {
  const { id } = await read($, me)
  const active = own.m + own.n > 0
  if (own.m !== sent.m || own.n !== sent.n || (active && now - sent.t >= HEARTBEAT - 0.5)) {
    sent = { t: now, ...own }
    await $.store.set(`s:${id}`, { t: Math.round(now * 10) / 10, ...own })
  }
  const all = { m: own.m, n: own.n, sessions: 1 }
  for (const key of (await $.store.keys()).filter(isId)) {
    if (key === `s:${id}`) continue
    const beat = await load($, key, isBeat)
    if (beat === undefined || now - beat.t > SILENT) await $.store.delete(key)
    else {
      all.m += beat.m
      all.n += beat.n
      all.sessions += 1
    }
  }
  return all
}

/** One look: count hours, take the numbers in, close the window that ended. */
async function look($: EngineInterface, limits: readonly Limit[], fresh: boolean): Promise<void> {
  if (off) return
  const now = await minutes($)
  const seen = { five: reading(limits, 'five_hour', now), week: reading(limits, 'seven_day', now), fresh }
  const all = await crew($, now, await mine($))
  const how = await mode($)
  for (let i = 0; i < 3; i++) {
    const held = await $.store.get('win', { isVersioned: true })
    const old = isWin(held.value) ? held.value : undefined
    if (old === undefined && seen.five === null) return
    const next = step(old, now, all, seen, await load($, 'cal', isCal))
    const { ended } = next
    let { win } = next
    // The row first: whoever loses the race for `win` finds it already there.
    if (ended !== undefined) {
      await swap($, 'hist', isHist, h => record(h, rowOf(ended, how), now))
      // Another account or plan: its prices are not these.
      if (ended.early) await $.store.delete('cal')
      else if (ended.win.H + ended.win.A > 0) {
        await swap($, 'cal', isCal, c => learn(c, ended.win.r, ended.win.s, plain(ended.win)))
      }
    }
    if (win !== undefined && win.goal < 0) {
      win = { ...win, goal: goal((await load($, 'hist', isHist))?.rows ?? [], win.w, now, TARGET, STOP) }
    }
    const w = win?.w ?? ended?.win.w ?? null
    if (w !== null && w !== undefined && (ended !== undefined || w.p !== old?.w?.p)) {
      await swap($, 'hist', isHist, h => recordWeek(h, w))
    }
    const done =
      win === undefined
        ? (await $.store.delete('win', { ifVersion: held.version })).isDeleted
        : (await $.store.set('win', win, { ifVersion: held.version })).isSet
    if (done) return
  }
}

/** Looks run one after another; a failed one is dropped, and the next starts clean. */
function queue($: EngineInterface, limits?: readonly Limit[]): Promise<unknown> {
  tail = tail
    .then(async () => look($, limits ?? (await $.session.usage()).rateLimits, limits !== undefined))
    .catch(() => undefined)
  return tail
}

/** Something started or ended: look a second later, once for a burst. */
function poke($: EngineInterface): void {
  if (poked) return
  poked = true
  $.clock.after(1_000, () => {
    poked = false
    void queue($)
  })
}

const EMPTY = 'No window has ended yet: the chart begins with the next reset.'
const NOTE = 'It shows what was left, not whether Rubato was the reason.'
const PANE = 'rubato-chart'
const HELP = 'Usage: /rubato [log | chart | forget]'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await update($, me, x => (x.id === '' ? { ...x, id: Math.random().toString(36).slice(2, 10) } : x))
    await $.command.register({ name: 'rubato', description: 'Usage pace: what is used, by how many agents' })
    $.clock.every(HEARTBEAT * 60_000, () => {
      void queue($)
    })
    poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (e.reason !== 'clear') await $.store.delete(`s:${(await read($, me)).id}`)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.measure', ($, e, next) => {
    if (e.changed.includes('rateLimits')) void queue($, e.rateLimits)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.state', ($, e, next) => {
    const now = e.status === 'waiting'
    if (now !== waiting) {
      waiting = now
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, me, x => ({ ...x, busy: true }))
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await update($, me, x => ({ ...x, busy: false }))
    else flows.delete(e.agentId)
    poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    if (e.workflow !== undefined && ran.agentId !== undefined) flows.add(ran.agentId)
    poke($)
    return ran
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'rubato' }, async ($, e) => {
    const [word = ''] = e.args.trim().split(/\s+/)
    if (word === 'forget') {
      off = true
      await tail
      for (const key of await $.store.keys()) await $.store.delete(key)
      return { text: 'Rubato erased everything it kept and stays silent in this session. Other open sessions go on recording until they close.' }
    }
    if (word === 'log') {
      off = false
      await $.store.set('cfg', { mode: 'log' })
      return { text: 'Rubato records only: no advice, nothing held.' }
    }
    if (word === 'chart') {
      const { isPlaced } = await $.ui.open({ id: PANE, title: 'Rubato: what was left' })
      if (isPlaced) return { text: 'Rubato opened the chart.' }
      const lines = bars(await load($, 'hist', isHist), 60)
      return { text: lines.length === 0 ? EMPTY : ['Left at each five-hour reset:', ...lines].join('\n') }
    }
    if (word !== '') return { text: HELP }
    await queue($)
    const now = await minutes($)
    const own = await mine($)
    const all = await crew($, now, own)
    return {
      text: status({
        now, mode: await mode($), win: await load($, 'win', isWin), hist: await load($, 'hist', isHist),
        mine: own.n, total: all.n, sessions: all.sessions,
      }),
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const hist = await load($, 'hist', isHist)
    if (hist === undefined || hist.rows.length === 0) return <Text dimColor>{EMPTY}</Text>
    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text>Left at each five-hour reset (goal: 5 to 10%)</Text>
          {bars(hist, Math.max(20, e.props.bodyColumns)).map(x => <Text>{x}</Text>)}
          <Text dimColor>{NOTE}</Text>
        </Box>
      )
    }
    const { Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" gap={1}>
        <Svg source={columns(hist, await minutes($))} alt={bars(hist, 60).join('; ')} isInteractive />
        <Text dimColor>Solid: Rubato steered. Pale: it only watched or advised. Outlined: nobody was at work. Red dot: the limit ran out early.</Text>
        <Text dimColor>{NOTE}</Text>
      </Box>
    )
  })
}
