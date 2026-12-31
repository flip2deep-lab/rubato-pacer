// One look at the clock, the limits and those at work, and when to look.
import type { EngineInterface } from 'claude-code'

import { entry, isAux, note, tick, upTo } from './aux'
import { pump } from './auto'
import { stepped } from './steps'
import { factOf, reading, record, recordWeek, rowOf, step } from './journal'
import { aim, goalOf, judge, room } from './judge'
import { learn, plain as firstPrice } from './pace'
import { show, trusted } from './screen'
import { HEARTBEAT, MIXED, MODES, SILENT, isCal, isHist, isWin } from './shape'
import type { Limit } from './shape'
import { S, crew, getPlan, mine, minutes, paused, plus, readPlan, remember, settings, stamp, weekFull, onWay } from './state'
import type { All } from './state'
import { load, swap, waited } from './store'

let poked = false
let ticks = 0
/** The count of the last look, as text. */
let counted = ''
const countOf = (x: All) => [x.here, x.n + x.still, x.sessions, x.unseen].join()
let tail: Promise<unknown> = Promise.resolve()

/** One look: count hours, take the numbers in, close the window that ended. */
async function look($: EngineInterface, limits: readonly Limit[], fresh: boolean, moved: boolean): Promise<void> {
  const now = await minutes($)
  // A session told to forget is still open: the others count it.
  if (S.off) return void (await crew($, now, await mine($)))
  S.hadFive ||= limits.some(x => x.kind === 'five_hour')
  S.five = reading(limits, 'five_hour', now) ?? S.five
  const seen = { five: reading(limits, 'five_hour', now), week: reading(limits, 'seven_day', now), fresh, moved }
  const plan = await getPlan($)
  const file = plan.path === '' ? undefined : await readPlan($, plan.path)
  const here = await mine($)
  const all: All = {
    ...(await crew($, now, here)),
    stamp: await stamp($),
    plan: file && { hash: file.hash, open: file.open, changed: file.hash !== plan.hash },
  }
  const how = await settings($)
  for (let i = 0; i < 3; i++) {
    const kept = await waited($, $.store.get('win', { isVersioned: true }))
    const old = isWin(kept.value) ? kept.value : undefined
    if (old === undefined && seen.five === null) break
    const next = step(old, now, all, seen, await load($, 'cal', isCal))
    // An ended window's last minutes count as they began.
    const ended = next.ended && { ...next.ended, win: aim(next.ended.win, old, S.set) }
    let win = next.win && aim(next.win, ended === undefined ? old : undefined, S.set)
    // The row first: who loses the race for `win` finds it there.
    if (ended !== undefined) {
      const row = rowOf(ended, how.mode)
      await swap($, 'hist', isHist, h => record(h, row, now))
      const open = ended.win.aux
      // Before this window itself is learned from.
      const fact = factOf(ended.win, await load($, 'cal', isCal))
      if (open !== undefined) await swap($, 'aux', isAux, a => note(a, entry(upTo(open, ended.win.t), row, ended.win.from, fact)))
      // Another account or plan: its prices are not these.
      if (ended.early) {
        if (!ended.same) await waited($, $.store.delete('cal'))
      } else if (ended.win.H + ended.win.A > 0) {
        await swap($, 'cal', isCal, c => learn(c, ended.win.r, ended.win.s, firstPrice(ended.win)))
      }
    }
    const week = win?.w ?? ended?.win.w ?? null
    if (week !== null && week !== undefined && (ended !== undefined || week.p !== old?.w?.p)) {
      await swap($, 'hist', isHist, h => recordWeek(h, week))
    }
    const mark = S.did
    const kinds = [...S.kinds]
    if (win !== undefined) {
      const mode = paused(how, now) ? MIXED : MODES.indexOf(how.mode)
      const v = judge(win, await load($, 'cal', isCal), undefined, now, all.n, S.set)
      const capped = v.know && v.can === S.set.agents && all.n + all.still >= S.set.agents && old?.r === win.r
      win = {
        ...win, mode: win.mode < 0 || win.mode === mode ? mode : MIXED,
        cap: win.cap + (capped ? Math.min(SILENT, win.t - old.t) : 0),
        did: plus(win.did, mark, 1),
      }
      const used = v.know ? v.used : win.p
      win.aux = tick(win.aux, win.t, {
        n: all.n, queued: all.q ?? 0, place: room(v, win, now, all.n + all.held, all.still, onWay(now) + all.coming, S.set), left: win.r - now,
        under: used < goalOf(win, now, S.set) - 7, v, kinds,
      })
    }
    const done =
      win === undefined
        ? (await waited($, $.store.delete('win', { ifVersion: kept.version }))).isDeleted
        : (await waited($, $.store.set('win', win, { ifVersion: kept.version }))).isSet
    if (!done) continue
    if (win !== undefined) {
      S.did = plus(S.did, mark, -1)
      S.kinds = S.kinds.map((x, i) => x - kinds[i]!)
    }
    await weekFull($, now)
    break
  }
  const chosen = await trusted($, how, now)
  await stepped($, chosen, now, all.n)
  const own = await mine($)
  await remember($, now)
  counted = countOf(all)
  await show($, chosen, now, all, own)
}

/** A minute has passed: the mark is renewed when due and the others' are read. A whole look when the count has
 * changed, and every few minutes as ever. */
export function minute($: EngineInterface): Promise<unknown> {
  if (++ticks % HEARTBEAT === 0) return queue($)
  tail = tail
    .then(async () => {
      const all = await crew($, await minutes($), await mine($))
      if (!S.off && countOf(all) !== counted) void queue($)
    })
    // What a look fails of, a look tells.
    .catch(() => undefined)
  return tail
}

/** When every look asked for is over. */
export const looked = () => tail

/** Minutes after which numbers told are asked for anew: their look stood behind ones that got no answer. */
const OLD = 3

/** Looks run one after another; a failed one is dropped. `at`: the minute `limits` were told. */
export function queue($: EngineInterface, limits?: readonly Limit[], moved = false, at?: number): Promise<unknown> {
  tail = tail
    .then(async () => {
      const told = limits !== undefined && (at === undefined || (await minutes($)) - at <= OLD) ? limits : undefined
      await look($, told ?? (await waited($, $.session.usage())).rateLimits, told !== undefined, told !== undefined && moved)
    })
    .then(() => { S.bad = 0 }, () => { S.bad += 1 })
    .then(() => pump($))
    .catch(() => undefined)
  return tail
}

/** Something started or ended: look a second later, once for a burst. */
export function poke($: EngineInterface): void {
  if (poked) return
  poked = true
  $.clock.after(1_000, () => {
    poked = false
    void queue($)
  })
}

let seen = 0
let had: string | undefined
/** The engine told its numbers. One said again counts too, but once a minute is enough. */
export async function measured($: EngineInterface, limits: readonly Limit[], isNew: boolean): Promise<void> {
  const now = await minutes($)
  if (!isNew && now - seen < 1) return
  seen = now
  if (isNew) S.weekly = reading(limits, 'seven_day', 0)
  const told = JSON.stringify(limits)
  const moved = isNew && had !== undefined && had !== told
  had = told
  void queue($, limits, moved, now)
}
