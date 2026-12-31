// What a person sees: the status line, toasts, the chart.
import type { EngineInterface, MatchedEvent, RenderElement } from 'claude-code'
import { atom, read, update } from 'claude-code'

import { remind } from './auto'
import { bars, columns } from './chart'
import { goalOf, room } from './judge'
import { priceOf } from './pace'
import { gathered, room as ducks } from './room'
import { isCal, isHist } from './shape'
import { S, isCfg, known, minutes, onWay, paused, verdict, weekFull } from './state'
import type { All, Cfg } from './state'
import { load, swap, waited } from './store'
import { line, sentences, span } from './text'
import { accept, refuse, trust } from './trust'
import type { Why } from './text'
import { counsel, flat, holdBack, hung } from './why'
import type { Flat, Hold } from './why'
import { words } from './words'
import type { Words } from './words'

/** Minutes what is written for a script holds. */
const STALE_SAY = 15
/** `hold`: add no agents, for a reason that is none of the named waits. */
type Told = 'more' | 'fewer' | 'hold' | 'unknown' | Hold | 'hung'
let last: Told = 'unknown'
let since = 0
let said: Told = 'unknown'
let still: Flat | undefined
/** Reset of the last window seen running. */
let past = 0
let spoke = 0

/** The verdict and what stands against its plain advice: a reason to add nobody, or an agent that may be stuck.
 * `watch` follows the percent standing still. */
export async function doubts($: EngineInterface, now: number, all: All, parked: number, watch = false) {
  const { n, still: resting, wait, held } = all
  const win = await known($, now)
  if (watch) still = flat(still, win, n, now)
  const found = await verdict($, now, n, win)
  // Live agents that do not run take their places under the ceiling, and so do those of a listed session that is
  // silent: the queue goes by the same.
  const top = Math.max(0, S.set.agents - resting - held)
  const v = found.know ? { ...found, can: Math.max(0, Math.min(found.can - held, top)) } : found
  // Whether it is the silent ones that leave no place.
  const coming = onWay(now) + all.coming
  const places = (taken: number) => room(found, win, now, taken, resting, coming, S.set)
  const kept = held > 0 && places(n + held) < 1 && places(n) >= 1 ? { unseen: all.unseen, places: held } : null
  const price = win === undefined ? null : priceOf(await load($, 'cal', isCal), win)
  // Being over what fits is still said; a wait is named whatever the room.
  const hold = v.know && v.can < n ? null : (wait ?? (v.know && v.can > n ? holdBack(v.left, n, parked) : null))
  const running = win !== undefined && now < win.r
  const goal = running ? goalOf(win, now, S.set) : S.set.target
  const c = counsel(v, n, top, hold, running && win.p >= goal)
  const why: Why = {
    c, v, parked, wait, goal, kept, top: S.set.agents, used: running ? win.p : null,
    week: running && win.w !== null && now < win.w.r ? { p: win.w.p, left: win.w.r - now } : null,
  }
  return { v, win, hold, why, stuck: hung(still, price?.c ?? null, now) }
}

/** The status line; none in the app, unless a terminal draws the session too and is still on its list of surfaces: an
 * idle one stays there, a closed one leaves. */
async function pin($: EngineInterface, text: string): Promise<void> {
  if (S.app && S.terminal) S.terminal = await waited($, $.session.surfaces()).then(x => x.includes('terminal'), () => true)
  $.ui.status(S.app && !S.terminal ? undefined : text)
}

/** The status line, and a toast when changed advice stays: in `auto` only of a stuck agent. */
export async function show($: EngineInterface, how: Cfg, now: number, all: All, own: { parked: number }): Promise<void> {
  const { n, wait } = all
  const live = all.n + all.still
  const counts = S.w.crew(all.here, live, all.sessions, all.unseen)
  await gathered($, all, now)
  if (how.mode === 'log') {
    await pin($, counts)
    return remind($, how, now, false, 0, past)
  }
  const { v, win, hold, why, stuck } = await doubts($, now, all, own.parked, true)
  const { c } = why
  const running = win !== undefined && now < win.r
  if (running) past = win.r
  const en = words('en')
  // Room to add is in the forecast already; why not to, is not.
  const lineIn = (w: Words) => {
    const base = line(v, w.crew(all.here, live, all.sessions, all.unseen), S.held.length, win, now, w)
    const told = c.act === 'more' || (!running && !why.kept) ? [] : sentences(why, w, true)
    return [base, ...told, stuck > 0 ? w.hung(span(stuck, w)) : ''].filter(x => x !== '').join(' · ')
  }
  await pin($, lineIn(S.w))
  const named = wait ?? hold
  const kind: Told =
    stuck > 0 ? 'hung'
    : c.act === 'fewer' ? 'fewer'
    : hold !== null ? hold
    : c.act === 'none' ? 'unknown'
    : c.act
  // For a script: the last forecast and advice, at no cost to the model. Times are minutes since 1970; after `till`
  // it is stale. `week`, the weekly reset, tells accounts apart. A session with no window of its own writes nothing.
  const t = Math.round(now * 10) / 10
  const priced = v.know && !v.unpriced
  if (win !== undefined) await waited($, $.store.set('say', {
    t, till: t + STALE_SAY, week: win.w?.r ?? null, mode: how.mode, reset: win.r, used: priced ? Math.round(v.used) : win.p,
    end: priced ? Math.round(v.end) : null, agents: n, can: v.know ? v.can : null,
    here: all.here, all: live, sessions: all.sessions, unseen: all.unseen,
    advice: named ?? kind, why: sentences(why, en).join(' '), line: lineIn(en),
  }))
  if (kind !== last) since = now
  // Stands a minute, and not again within a quarter of an hour: no flicker.
  // A spent week is told once, with its date, by the step that names it.
  const dated = c.act === 'hold' && c.by === 'week' && kind !== 'hung' && S.weekly !== null && now < S.weekly.r
  if (!dated && (c.act !== 'none' || kind === 'hung') && now - since >= 1 && kind !== said && now - spoke >= 15) {
    const shown = how.mode === 'manual' || kind === 'hung'
    // What was not shown is not said: a change to `manual` brings it.
    said = shown ? kind : 'unknown'
    if (shown) {
      spoke = now
      $.ui.toast(kind === 'hung' ? S.w.hung(span(stuck, S.w)) : sentences(why, S.w).join(' '))
    }
  }
  last = kind
  // Not over an unanswered question.
  const nobody = live + all.away + all.q! === 0 && S.held.length === 0 && !paused(how, now) && !S.waiting
  const room = v.know && v.can > n && hold === null && stuck === 0
  // Past the reset, with no reading yet, the limit is free unless the week is spent.
  const reset = wait === null && !running && past > 0 && now >= past && !(await weekFull($, now)) ? past : 0
  await remind($, how, now, nobody && (room || reset > 0), reset, past)
}

/** Whether `auto` is offered above the prompt. */
const offered = atom({ plugin: 'rubaduck', key: 'offer' } as const, false, { shape: 'offer-1' })
export async function offering($: EngineInterface, is: boolean): Promise<void> {
  if ((await waited($, read($, offered))) !== is) await waited($, update($, offered, () => is))
}

/** R30-10, at each look: back to `log` with one line of why, or the offer of `auto`. Answers the choice as it is
 * now; what fails here does not fail the look. */
export async function trusted($: EngineInterface, how: Cfg, now: number): Promise<Cfg> {
  try {
    const t = await trust($, now, how.mode)
    await offering($, t.offer)
    if (t.back === null) return how
    const back: Cfg = { mode: 'log', back: t.back.after ?? 0 }
    // The person may have chosen meanwhile.
    await swap($, 'cfg', isCfg, old => (old?.mode === 'auto' ? back : undefined))
    await waited($, $.store.delete('say'))
    $.ui.toast(S.w.trustBack(t.back.why))
    return back
  } catch {
    return how
  }
}

/** The offer, above the prompt. */
export async function above($: EngineInterface, e: MatchedEvent<'ui.render', { component: 'AbovePrompt' }>, below: RenderElement) {
  if (e.props.hasSurvey) return below
  const asks = await read($, offered)
  const under = await ducks($, e, below, asks)
  if (!asks) return under
  const { Box, Text, Button } = $.ui.resolve(e)
  const yes = async () => {
    await $.store.set('cfg', { mode: 'auto' })
    await accept($, await minutes($))
    await offering($, false)
  }
  const no = async () => {
    await refuse($, await minutes($))
    await offering($, false)
  }
  return (
    <Box flexDirection="column">
      {under}
      <Text>{S.w.trustOffer}</Text>
      <Box gap={2}>
        <Button key="trust-yes" label={S.w.trustYes} onPress={yes} />
        <Button key="trust-no" label={S.w.trustNo} onPress={no} />
      </Box>
    </Box>
  )
}

/** The pane of `/rubaduck chart`. */
export async function pane($: EngineInterface, e: MatchedEvent<'ui.render', { component: 'Pane' }>) {
  const { Box, Text } = $.ui.resolve(e)
  const hist = await load($, 'hist', isHist)
  if (hist === undefined || hist.rows.length === 0) return <Text dimColor>{S.w.noChart}</Text>
  if (e.surface === 'terminal') {
    return (
      <Box flexDirection="column">
        <Text>{S.w.five}</Text>
        {bars(hist, Math.max(20, e.props.bodyColumns), S.w).map(x => <Text>{x}</Text>)}
        <Text dimColor>{S.w.note}</Text>
      </Box>
    )
  }
  const { Svg } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" gap={1}>
      <Svg source={columns(hist, await minutes($), S.w)} alt={bars(hist, 60, S.w).join('; ')} isInteractive />
      <Text dimColor>{S.w.legend}</Text>
      <Text dimColor>{S.w.note}</Text>
    </Box>
  )
}
