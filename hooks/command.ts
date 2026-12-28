// `/rubaduck` and its words.
import type { EngineInterface } from 'claude-code'

import { note, pump, start, tell } from './auto'
import { bars } from './chart'
import { looked, queue } from './look'
import { isAux } from './aux'
import { priceOf } from './pace'
import { dropped } from './queue'
import { report } from './report'
import { weekAhead } from './steps'
import { when } from './chart'
import { herdGone, setRoom } from './room'
import { doubts, offering } from './screen'
import { share } from './share'
import { isCal, isHist } from './shape'
import { FIRST, NONE, S, between, crew, forgetCommands, getPlan, isCfg, isId, keep, known, mine, minutes, noFive, readPlan, setPlan, settings, spentTill, stamp, taking, weekFull } from './state'
import { SPENT, accept, trust } from './trust'
import { load, swap } from './store'
import { sentences, span, status } from './text'

/** As `register.tsx` spells it, where the engine wants it in plain letters. */
const PANE = 'rubaduck-chart'

/** `/rubaduck plan [<file> | off]` */
async function name($: EngineInterface, path: string): Promise<string> {
  if (path === 'off') {
    await setPlan($, () => NONE)
    return S.w.planOff
  }
  if (path === '') return (await told($)) ?? S.w.planNone
  const full = await absolute($, path)
  const x = await readPlan($, full)
  if (x === undefined) return S.w.planUnread
  if (x.items === 0) return S.w.planEmpty
  // The half hour since the last word is kept.
  await setPlan($, old => ({ path: full, hash: x.hash, asked: false, said: '', at: old.at }))
  return S.w.planAgreed(x.open, x.items)
}

async function told($: EngineInterface): Promise<string | undefined> {
  const plan = await getPlan($)
  if (plan.path === '') return undefined
  const x = await readPlan($, plan.path)
  return x === undefined ? S.w.planUnread : x.hash !== plan.hash ? S.w.planChanged : S.w.planAgreed(x.open, x.items)
}

/** The session may change its directory. */
async function absolute($: EngineInterface, path: string): Promise<string> {
  return /^([a-z]:)?[\\/]/i.test(path) ? path : `${await $.session.cwd()}/${path}`
}

/** A path as a person writes it: in quotes, or from the home directory. Null when it is not one. */
async function typed($: EngineInterface, said: string): Promise<string | null> {
  let path = /^(["']).*\1$/.test(said) ? said.slice(1, -1) : said
  if (/^~([\\/]|$)/.test(path)) {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    if (home === undefined) return null
    path = home + path.slice(1)
  }
  return path === '' || /^[~'"]|['"]$|[\x00-\x1f"]|[\\/]$/.test(path) ? null : path
}

/** Writes the shared text where the person said, never over a file, and into no folder that is not there. */
async function save($: EngineInterface, said: string, text: string): Promise<string> {
  try {
    const path = await typed($, said)
    if (path === null) return S.w.shareOdd
    const full = await absolute($, path)
    const dir = full.slice(0, Math.max(full.lastIndexOf('/'), full.lastIndexOf('\\'))) || '/'
    if (!(await $.fs.stat(dir).then(x => x.kind === 'dir', () => false))) return S.w.shareNoDir
    const { isSet } = await $.fs.write(full, `${text}\n`, { ifVersion: 0 })
    return isSet ? S.w.shareSaved : S.w.shareExists
  } catch {
    return S.w.shareFailed
  }
}

/** Answers `/rubaduck <args>`. */
export async function answer($: EngineInterface, args: string): Promise<{ text: string; isTextDisplayOnly?: true }> {
  const [word = '', more = ''] = args.trim().split(/\s+/)
  const now = await minutes($)
  // What waits now waits on: said with the mode, so that it is what happens.
  const waits = async (by: (n: number, at: string) => string) => {
    const till = S.held.length === 0 ? 0 : await spentTill($, now).catch(() => 0)
    return till === 0 ? '' : `\n${by(S.held.length, when(till))}`
  }
  // With the limit free a word that holds nobody lets the whole queue go.
  const letGo = async (spent: number) => {
    if (spent > 0 || !S.slow) return
    S.slow = false
    await keep($)
  }
  if (word === 'plan') return { text: await name($, args.trim().slice(word.length).trim()) }
  if (word === 'forget') {
    S.off = true
    await offering($, false)
    await setPlan($, () => NONE)
    forgetCommands()
    await looked()
    await letGo(await spentTill($, now).catch(() => 0))
    const all = await pump($, true)
    // The marks stay: the others go on counting their sessions and this one.
    for (const key of (await $.store.keys()).filter(x => !isId(x))) await $.store.delete(key)
    $.ui.status(undefined)
    await herdGone($)
    return { text: S.w.forgot + (all > 0 ? `\n${S.w.released(all)}` : '') + (await waits(S.w.spentWait)) }
  }
  if (word === 'log' || word === 'manual' || word === 'auto') {
    S.off = false
    // What `auto` is judged by starts when it is turned on, not when it is named again.
    if (word === 'auto' && (await settings($)).mode !== 'auto') await accept($, now)
    await $.store.set('cfg', { mode: word })
    await offering($, false)
    if (word === 'log') await $.store.delete('say')
    if (word !== 'auto') await letGo(await spentTill($, now).catch(() => 0))
    void queue($)
    const said = word === 'log' ? S.w.setLog : word === 'manual' ? S.w.setManual : S.w.setAuto
    return { text: said + (await waits(word === 'auto' ? S.w.spentFit : S.w.spentWait)) }
  }
  if (word === 'room' && (more === 'on' || more === 'off')) {
    await setRoom($, more === 'on')
    return { text: more === 'on' ? S.w.roomOn : S.w.roomOff }
  }
  if (word === 'pause') {
    const long = between(more === '' ? undefined : Number(more), 1, 1440, 60)
    // Looks that fail must not keep the person from pausing.
    const spent = await spentTill($, now).catch(() => 0)
    await letGo(spent)
    await swap($, 'cfg', isCfg, old => ({ mode: old?.mode ?? FIRST, until: now + long, ...(old?.back !== undefined && { back: old.back }) }))
    void queue($)
    return { text: spent === 0 ? S.w.setPause(span(long, S.w)) : S.w.setPauseSpent(span(long, S.w), when(spent)) }
  }
  if (word === 'run' || word === 'drop') {
    const i = word === 'run' && more === '' ? 0 : Number(more) - 1
    const x = S.held[i]
    if (x === undefined) return { text: S.held.length === 0 ? S.w.empty : S.w.help }
    S.held.splice(i, 1)
    taking([x])
    if (!(await keep($))) {
      S.held.splice(i, 0, x)
      S.taken.pop()
      return { text: S.w.unkept(x.what) }
    }
    if (word === 'run') {
      const till = await spentTill($, now).catch(() => 0)
      void start($, x).then(() => tell($)).catch(() => undefined)
      return { text: till === 0 ? S.w.started(x.what) : S.w.runSpent(x.what, when(till)) }
    }
    S.did[3] += 1
    // Read with the next request; no turn is started for it.
    await note($, dropped(x))
    return { text: S.w.dropped(x.what) }
  }
  if (word === 'chart') {
    const { isPlaced } = await $.ui.open({ id: PANE, title: S.w.chart })
    if (isPlaced) return { text: S.w.opened }
    const lines = bars(await load($, 'hist', isHist), 60, S.w)
    return { text: lines.length === 0 ? S.w.noChart : [S.w.five, ...lines].join('\n') }
  }
  if (word === 'report') {
    // A window that has just ended is closed first.
    await queue($)
    const { mode } = await settings($)
    const own = await mine($)
    const all = await crew($, now, own)
    const { why } = await doubts($, now, all, own.parked)
    const advice = mode === 'log' ? [] : sentences(why, S.w)
    return { text: report(await load($, 'hist', isHist), mode, S.w, await load($, 'cal', isCal), advice) }
  }
  if (word === 'share') {
    // A window that has just ended is closed first.
    await queue($)
    const text = share({
      hist: await load($, 'hist', isHist), aux: await load($, 'aux', isAux), cal: await load($, 'cal', isCal),
      mode: (await settings($)).mode, set: S.set, stamp: await stamp($),
    })
    const path = args.trim().slice(word.length).trim()
    const saved = path === '' ? '' : `\n${await save($, path, text)}`
    // Not for the model: the person decides who reads it.
    return { text: `${S.w.shareNote}${saved}\n\n${text}`, isTextDisplayOnly: true }
  }
  if (word !== '') return { text: S.w.help }
  await queue($)
  const own = await mine($)
  const all = await crew($, now, own)
  const how = await settings($)
  const { v, win, stuck, why } = await doubts($, now, all, own.parked)
  const end = await weekAhead($, now)
  const last = (await load($, 'hist', isHist))?.rows.at(-1)
  const none = await noFive($, now)
  const cal = await load($, 'cal', isCal)
  const priced = cal !== undefined || (win !== undefined && priceOf(cal, win) !== null)
  const planned = how.mode === 'log' ? undefined : await told($)
  const t = how.mode === 'auto' ? null : await trust($, now, how.mode)
  const toward = t === null ? '' : `\n${t.quiet > 0 ? S.w.trustQuiet(t.quiet) : t.left > 0 ? S.w.trustLeft(t.left) : S.w.trustOffer}${t.skip && (t.quiet > 0 || t.left > 0) ? `\n${S.w.trustSkip(t.skip, SPENT)}` : ''}`
  return {
    text: status({
      now, none, mode: how.mode, until: how.until ?? 0, win, spent: await weekFull($, now), last,
      verdict: v, mine: all.here, total: all.n + all.still, top: S.set.agents, sessions: all.sessions, unseen: all.unseen, waiting: S.held,
      why, stuck, ready: how.mode === 'log' && priced && !none,
    }, S.w) + (end === null ? '' : `\n${S.w.weekAbout(when(end))}`) + toward + (planned === undefined ? '' : `\n${planned}`),
  }
}
