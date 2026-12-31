// R30-08 and R30-09: the two steps before the five-hour limit, and the week.
import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type { Said } from '../types'
import { when } from './chart'
import { SAME } from './journal'
import { weekEnd, weekPace } from './pace'
import { isHist } from './shape'
import type { Win } from './shape'
import { S, free, getMe, known, submit, verdict } from './state'
import type { Cfg } from './state'
import { load, swap, waited } from './store'
import { isWeekNear, rung } from './why'

/** Silent minutes after the reset before the conversation is asked to go on. */
const QUIET = 5
/** Minutes after a reset the word to go on is still said; chosen by the project. */
const LATE = 60
/** Turns of its own in one window, all sessions together. */
const TURNS = 3

const NONE: Said = { r: 0, said: 0, full: false, week: 0, out: 0, toast: 0 }
const marks = atom({ plugin: 'rubaduck', key: 'steps' } as const, NONE, { shape: 'steps-2' })

type Turns = { r: number; n: number }
/** The minute a letter was last refused. */
let refused = -Infinity

const isTurns = (x: unknown): x is Turns =>
  typeof x === 'object' && x !== null && typeof (x as Turns).r === 'number' && typeof (x as Turns).n === 'number'

const save = (used: number, minutes: number) =>
  `Rubaduck: the five-hour usage limit is at ${used}% and resets in ${minutes} minutes; at the present pace it will run out before that. ` +
  'Have what is long or far from done saved now (commit or note where it stands), and start nothing new.'
const stop = (used: number, minutes: number) =>
  `Rubaduck: the five-hour usage limit is at ${used}% and resets in ${minutes} minutes. ` +
  'Stop the agents that will not finish in time and write down where each of them stopped, so the work can go on after the reset.'
const ON = 'Rubaduck: the five-hour limit has been reset. Continue the work that was saved, one task at a time.'
const week = (used: number, at: number, reset: string) =>
  `Rubaduck: the weekly usage limit is at ${used}%, near the stop at ${at}%; it resets on ${reset}. ` +
  "Save the week's work: commit or note where each task stands, and start nothing long."

/** The minute the week comes to its stop at the pace of the last day, when that is before its reset; else null. */
export async function weekAhead($: EngineInterface, now: number): Promise<number | null> {
  const win = await known($, now)
  const rows = (await load($, 'hist', isHist))?.rows ?? []
  return weekEnd(weekPace(rows, win ?? ({ t: now, from: now, ws: 0 } as Win)), S.weekly, now, S.set.week)
}

/** A turn of Rubaduck's own in the window of `r`, of the few all sessions have together: takes it, or with
 * `take` false only asks whether one is left. */
export async function turnFor($: EngineInterface, r: number, take = true): Promise<boolean> {
  let mine = false
  const held = await swap($, 'turns', isTurns, old => {
    const n = old !== undefined && Math.abs(old.r - r) <= SAME ? old.n : 0
    mine = n < TURNS
    return mine && take ? { r, n: n + 1 } : undefined
  })
  return held && mine
}

/** The turn taken in the window of `r` was not used. */
async function untake($: EngineInterface, r: number): Promise<void> {
  await swap($, 'turns', isTurns, old => (old !== undefined && Math.abs(old.r - r) <= SAME && old.n > 0 ? { r: old.r, n: old.n - 1 } : undefined))
}

/** A word to the conversation of this session, never to an agent: into a running turn, or as a turn of its own
 * while Rubaduck has any left in the window of `r`; the last one, to stop, is not of those few and needs none. `told` marks it once it has entered; refused, it is tried again,
 * a minute later at the soonest. */
async function tell($: EngineInterface, kind: string, text: string, r: number, now: number, told: (m: Said) => Said): Promise<void> {
  if (S.letters.has(kind) || now - refused < 1) return
  const { busy } = await getMe($)
  const counted = !busy && kind !== 'stop'
  if (counted && !(await turnFor($, r))) return
  S.letters.add(kind)
  // Held till the engine answers: a wait that ends does not end the call, and the letter would go twice.
  void submit($, text, busy)
    .then(async taken => {
      if (!taken) {
        refused = now
        if (counted) await untake($, r)
        return
      }
      if (counted) S.did[2] += 1
      if (!busy) S.woke = Math.max(S.woke, now)
      // An answer that came very late says nothing of a window begun since.
      await waited($, update($, marks, m => (m.r > r + SAME ? m : told(m))))
    })
    .catch(() => undefined)
    .finally(() => S.letters.delete(kind))
}

async function step($: EngineInterface, how: Cfg, now: number, n: number): Promise<void> {
  if (S.off) return
  // Out of `auto` nothing is to be gone on with: the word is taken back.
  if (how.mode !== 'auto' && (await waited($, read($, marks))).said > 0) await waited($, update($, marks, m => ({ ...m, said: 0 })))
  if (how.mode === 'log') return
  const win = await known($, now)
  const old = await waited($, read($, marks))
  const mark = { ...old }
  const { busy, ended = 0 } = await getMe($)
  const agents = (await waited($, $.agent.list())).some(x => x.status === 'running')
  const auto = !free(how, now)
  const same = win !== undefined && Math.abs(mark.r - win.r) <= SAME
  // A percent that fell inside its window began a new one: the steps of the old one are not its.
  if (same && mark.from !== undefined && mark.from !== win.from) Object.assign(mark, { said: 0, full: false, from: undefined })
  if (mark.said > 0) {
    if (same && win.p >= 100) mark.full = true
    if (now >= mark.r) {
      // A window cut off at its limit goes on by Claude Code's own doing: one continuation, not two.
      const hist = await load($, 'hist', isHist)
      const full = mark.full || (hist?.rows.some(x => Math.abs(x[0] - mark.r) <= SAME && x[1] >= 100) ?? false)
      const spent = S.weekly !== null && now < S.weekly.r && S.weekly.p >= S.set.week
      // Long after the reset the saved work is no longer what the person is at.
      if (full || now - mark.r >= LATE) mark.said = 0
      else if (auto && !busy && !spent && now - Math.max(mark.r, ended) >= QUIET) {
        const over = mark.r
        await tell($, 'on', ON, win?.r ?? over, now, m => (m.r === over ? { ...m, said: 0 } : m))
      }
    }
  }
  const v = win === undefined ? undefined : await verdict($, now, n, win)
  // A made up price sends no letter.
  const at = v === undefined || (v.know && v.unpriced) ? 0 : rung(v, n)
  // Past the last step nothing is said and no turn is begun.
  const shut = at === 3
  if (auto && agents && !shut && win !== undefined && v !== undefined && at > (same ? mark.said : 0)) {
    const left = Math.max(0, Math.round(win.r - now))
    const text = (at === 1 ? save : stop)(Math.round(v.know ? v.used : win.p), left)
    await tell($, at === 1 ? 'save' : 'stop', text, win.r, now, m => ({
      ...m, r: win.r, from: win.from, said: Math.max(Math.abs(m.r - win.r) <= SAME && m.from === win.from ? m.said : 0, at), full: win.p >= 100,
    }))
  }
  const all = S.weekly
  if (all !== null && now < all.r) {
    const reset = when(all.r)
    if (win !== undefined && Math.abs(mark.toast - win.r) > SAME) {
      const end = await weekAhead($, now)
      if (end !== null) {
        mark.toast = win.r
        $.ui.toast(S.w.weekAbout(when(end)))
      }
    }
    if (all.p >= S.set.week && Math.abs(mark.out - all.r) > SAME) {
      mark.out = all.r
      $.ui.toast(S.w.weekUntil(`${Math.round(all.p)}%`, reset))
    }
    if (auto && !shut && win !== undefined && win.p < 97 && (busy || agents) && Math.abs(mark.week - all.r) > SAME && isWeekNear(win, now, S.set.week)) {
      await tell($, 'week', week(Math.round(all.p), S.set.week, reset), win.r, now, m => ({ ...m, week: all.r }))
    }
  }
  // Only what changed here: a letter taken meanwhile has marked itself.
  const changed = Object.entries(mark).filter(([k, x]) => old[k as keyof Said] !== x)
  if (changed.length > 0) await waited($, update($, marks, m => ({ ...m, ...Object.fromEntries(changed) })))
}

/** The end of a look. What fails here does not fail the look: the queue goes on. */
export async function stepped($: EngineInterface, how: Cfg, now: number, n: number): Promise<void> {
  await step($, how, now, n).catch(() => undefined)
}
