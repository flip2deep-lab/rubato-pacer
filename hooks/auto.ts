// `auto`: the queue, and what Claude is told.
import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type { Held } from '../types'
import { patience, room } from './judge'
import { poke, queue } from './look'
import { APART, IDLE } from './plan'
import { GAVE_UP, LAUNCH, PLACE, leftBehind, QUEUED, gaveUp, TWIN, bare, failed, give, isPlaces, nudge, take, tooLong } from './queue'
import { SAME } from './journal'
import { isWin } from './shape'
import { BLIND, isCfg, S, crew, free, getMe, getPlan, isCount, keep, known, mine, minutes, noFive, taking, onWay, paused, plus, readPlan, setPlan, settings, spentTill, stopped, submit, verdict, weekFull, weekGuess } from './state'
import { turnFor } from './steps'
import type { Cfg } from './state'
import { load, swap, waited, within, NO_ANSWER } from './store'
import { lose, returned } from './trust'
import { SHUT } from './why'

/** Minutes between turns of its own. */
const WAKE = 30
let pumping = false
/** What is to be said of the queue's tasks and has not entered the conversation yet. Claude waits for these agents, so
 * it outlives a reload of the plugin. */
const news = atom({ plugin: 'rubaduck', key: 'news' } as const, [] as string[], { shape: 'news-1' })
/** Turns of its own that word may take in a window; the one after them ends the queue. */
const WORDS = 3
const wakes = atom({ plugin: 'rubaduck', key: 'wakes' } as const, { r: 0, n: 0 }, { shape: 'wakes-1' })
/** The news is being sent; the minute it was last refused. */
let posting = false
let refused = -Infinity
let ticking = false
/** The window in which a turn asked about what waited too long. */
let asked = -1
let gate: Promise<unknown> = Promise.resolve()
/** Calls for a place that got no answer: who stood behind one does not wait for it in turn. */
let hung = 0
/** Since when there is room and nobody works, or 0. */
let idle = 0


/** True when one more agent may start. Ceiling and weekly stop are the person's word; the five-hour
  * limit counts once prices are known. */
function admit($: EngineInterface, now: number): Promise<boolean> {
  // In turn: ten calls of one message must not all take the same place.
  const before = hung
  const one = gate.then(async () => {
    if (hung !== before) throw new Error(NO_ANSWER)
    return within($, place($, now)).catch(error => {
      if (String(error).includes(NO_ANSWER)) hung += 1
      throw error
    })
  })
  gate = one.catch(() => undefined)
  return one
}
async function place($: EngineInterface, now: number): Promise<boolean> {
  if (await weekFull($, now)) return false
  if ((await weekGuess($, now)) !== null) return false
  const { id } = await getMe($)
  for (let i = 0; i < 3; i++) {
    // The version before the count: a place taken meanwhile fails the write, and all is counted anew.
    const kept = await waited($, $.store.get('slot', { isVersioned: true }))
    const t = await minutes($)
    const own = await mine($)
    const { n, still, held, coming } = await crew($, t, own)
    const win = await known($, t)
    const places = room(await verdict($, t, n, win), win, t, n + held, still, onWay(t, own.way) + coming, S.set)
    const next = take(isPlaces(kept.value) ? kept.value : undefined, id, await minutes($), places)
    if (next === undefined) return false
    if (kept.value !== undefined && !isPlaces(kept.value)) await waited($, $.store.set('slot.bad', kept.value))
    if ((await waited($, $.store.set('slot', next, { ifVersion: kept.version }))).isSet) return true
  }
  return false
}

/** A call let through may wait long for its permission: its agent is counted as on its way till the call is
 * answered. Returns what ends that. */
function launch($: EngineInterface, t: number): () => void {
  const one = { t }
  S.asking.push(one)
  return () => {
    S.asking = S.asking.filter(x => x !== one)
    poke($)
  }
}

/** Tells the other sessions of an agent before it is asked for. False: the place asked for at `t` has lapsed meanwhile, as
 * in a session that slept, and may be another's by now. A mark that fails or gets no answer holds nobody: the clock is
 * still asked, for the wait may end first after a sleep. */
async function marked($: EngineInterface, t: number): Promise<boolean> {
  await within($, (async () => crew($, await minutes($), await mine($)))()).catch(() => undefined)
  return within($, minutes($)).then(now => now - t < PLACE, () => true)
}

/** The agent is counted from here on, so its place goes back. */
export async function seat($: EngineInterface): Promise<void> {
  await crew($, await minutes($), await mine($))
  const { id } = await getMe($)
  await swap($, 'slot', isPlaces, old => give(old, id))
}

/** Whether this call waits: what to tell Claude then. One let through by its place gets what ends its launch. */
export async function hold($: EngineInterface, e: Record<string, unknown>): Promise<string | false | (() => void)> {
  // Every call of the engine on the way has its time: in doubt nobody is held.
  const now = await within($, minutes($))
  // Looks that fail hold only by a limit that is known, and by the choice last read.
  const blind = S.bad >= BLIND
  if (!(await within($, mayWait($, now, blind)))) return false
  // The same call waits once.
  if (S.held.some(x => JSON.stringify(x.input) === JSON.stringify(bare(e)))) return TWIN
  // Whoever came first goes first.
  if (!blind && S.held.length === 0 && (await admit($, now))) {
    const end = launch($, now)
    if (await marked($, now)) return end
    end()
  }
  const what = String(e.description ?? '')
  // Reckoned once, from this minute: a reset that passes meanwhile takes nothing from it.
  const reset = (await within($, known($, now)).catch(() => undefined))?.r ?? S.five?.r ?? null
  const one = { what, t: now, wait: patience(reset, now, false), input: bare(e) }
  $.ui.toast(S.w.held(what))
  poke($)
  // Last: if anything above failed, the agent starts, and must not wait too.
  S.held.push(one)
  S.did[0] += 1
  await within($, keep($)).catch(() => undefined)
  return QUEUED
}

/** Whether anything at all may hold a new agent. */
async function mayWait($: EngineInterface, now: number, blind: boolean): Promise<boolean> {
  if (blind && (await stopped($, now)) === null) return false
  const how = await settings($).catch(error => {
    if (!blind || S.how === null) throw error
    return S.how
  })
  if (free(how, now) || !(await waited($, $.agent.limits())).isBackgroundEnabled) return false
  // A `-p` run ends with its turn: what waits there would never start.
  if (S.headless && (await waited($, $.session.surfaces())).length === 0) return false
  return blind || !(await noFive($, now))
}

async function add($: EngineInterface, text: string): Promise<void> {
  const write = update($, news, all => [...all, text])
  await waited($, write).catch(() => {
    S.unsaid.push(text)
    // It may land yet, and the word would be there twice: one of the two goes, the written one if the other has gone
    // to Claude or is on its way.
    void write.then(() => {
      if (without(S.unsaid, S.flying).includes(text)) S.unsaid = without(S.unsaid, [text])
      else return update($, news, x => without(x, [text]))
    }).catch(() => undefined)
  })
}

/** Fails when a hook above refuses: the call resolves to why then, and nothing was read. */
async function append($: EngineInterface, text: string): Promise<void> {
  const ran = await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  if (ran?.deny !== undefined) throw new Error(ran.deny)
}
/** The minute a note was last refused or failed. */
let denied = -Infinity

/** What Claude reads with its next request. It is said once it has entered; refused, it is tried again. One on its way
 * is not sent again, and holds no other. */
export async function note($: EngineInterface, text?: string): Promise<void> {
  if (text !== undefined) S.notes.push(text)
  try {
    for (;;) {
      if (denied > -Infinity && Math.abs((await minutes($)) - denied) < 1) return
      const said = without(S.notes, S.appending)[0]
      if (said === undefined) return
      S.appending.push(said)
      // Taken off by the answer, in time or late.
      await waited($, append($, said)
        .then(() => { S.notes = without(S.notes, [said]) }, async error => {
          denied = await minutes($)
          throw error
        })
        .finally(() => { S.appending = without(S.appending, [said]) }))
    }
  } catch {
    // The next look tries again.
  }
}

/** `from` less one of each of `gone`: a late answer takes off what it said, whatever has been added since. */
function without(from: readonly string[], gone: readonly string[]): string[] {
  const rest = [...from]
  for (const x of gone) {
    const i = rest.indexOf(x)
    if (i >= 0) rest.splice(i, 1)
  }
  return rest
}

/** Claude's own rules and permissions apply. */
export async function start($: EngineInterface, x: Held): Promise<void> {
  S.starting += 1
  let why: string | undefined
  try {
    const ran = await $.agent.call({ tool: 'Agent', input: x.input })
    why = ran.deny ?? (ran.isError ? String(ran.text ?? '') : undefined)
    if (why === undefined) {
      S.did[1] += 1
      $.ui.toast(S.w.started(x.what))
      return
    }
  } catch (error) {
    why = String(error)
  } finally {
    S.starting -= 1
  }
  S.did[3] += 1
  $.ui.toast(S.w.failed(x.what))
  await add($, failed(x, why))
}

/** A minute has passed since the queue was last looked at. */
let due = false

/** Starts what fits, in order; `all` lets everything go. */
export async function pump($: EngineInterface, all = false): Promise<number> {
  let gone = 0
  if (pumping) return gone
  pumping = true
  try {
    if (S.held.length > 0) {
      // Set first: a failure below must not stop the minutes.
      if (!ticking) {
        $.clock.after(60_000, () => {
          ticking = false
          due = true
          void queue($)
        })
        ticking = true
      }
      // Looks that fail say nothing to hold by: one a minute goes, in order, unless the last numbers known stop it.
      const blind = S.bad >= BLIND
      let late: Held[] = []
      const minute = due
      due = false
      let go = all || (blind && minute)
      // After a return to `log` by itself the queue goes one a minute too.
      let slow = false
      const now = blind ? await minutes($).catch(() => 0) : await minutes($)
      // Whatever the mode says, nothing of the queue goes into a spent five-hour limit.
      const spent = now > 0 ? await spentTill($, now).catch(() => 0) : 0
      if (spent > 0 && !S.slow) {
        S.slow = true
        await keep($)
      }
      const stop = blind && !all && now > 0 ? await stopped($, now) : null
      if (stop) go = false
      if (!blind || stop) {
        let week = stop?.week ?? null
        if (!blind) {
          const win = await known($, now)
          const full = await weekFull($, now)
          week = full ? S.weekly!.r : ((await weekGuess($, now)) ?? (win?.w && now < win.w.r && win.w.p >= S.set.week ? win.w.r : null))
        }
        const patient = (x: Held) => now - x.t < (week === null ? (x.wait ?? patience(null, x.t, false)) : patience(null, x.t, true))
        late = S.held.filter(x => !patient(x))
        if (late.length > 0) {
          S.held = S.held.filter(patient)
          S.did[3] += late.length
          taking(late)
          await keep($)
          await ask($, now, tooLong(late, week))
        }
        // A store that answers nothing tells no choice of the person's: the limit known holds.
        go ||= await settings($).then(
          how => {
            // A pause is looked at first: it lets go what it can.
            const after = how.mode === 'log' && !paused(how, now) ? how.back : undefined
            slow = free(how, now) && (S.slow || after !== undefined)
            return free(how, now) && (!slow || (minute && now >= (after ?? 0)))
          },
          error => { if (!blind) throw error; return false },
        )
      }
      // The minute a place was asked for, or 0: none asked.
      let at = 0
      // One at a time: the next look counts it before the next one goes.
      for (let first = true; !spent && S.held.length > 0 && (all || (go && (!(blind || slow) || first)) || (!blind && !slow && first && (await admit($, at = await minutes($))))); first = false) {
        S.starting += 1
        try {
          if (at > 0 && !(await marked($, at))) break
          const x = S.held.shift()
          if (x === undefined) break
          // Written down before it starts: a task never begins twice, whatever fails after.
          taking([x])
          if (!(await keep($))) {
            S.held.unshift(x)
            S.taken.pop()
            break
          }
          gone += 1
          // Not waited for: a question of permission must not stop the looks.
          void start($, x).then(() => tell($)).catch(() => undefined)
        } finally {
          // `start` counts it from its first moment.
          S.starting -= 1
        }
      }
      // The other sessions must see what is asked for before they give its place away.
      if (gone > 0) await (async () => crew($, await minutes($), await mine($)))().catch(() => undefined)
    }
    await tell($)
  } finally {
    pumping = false
  }
  return gone
}

/** A turn of its own once a window, none on a spent week; else read with the next request. */
async function ask($: EngineInterface, now: number, text: string): Promise<void> {
  // What waited too long is off the queue already: nothing here may fail before it is told.
  const win = await load($, 'win', isWin).catch(() => undefined)
  const spent = await weekFull($, now).catch(() => false)
  if (!spent && asked !== (win?.r ?? 0)) {
    asked = win?.r ?? 0
    await add($, text)
  } else await note($, text)
}

/** Tasks do not start: nothing more is queued, `auto` goes back to `log`, and Claude is told what never ran. */
async function giveUp($: EngineInterface, now: number, r: number): Promise<void> {
  let was = false
  // The person may have chosen meanwhile: then nothing is ended, and nothing is said of a mode that is not.
  await swap($, 'cfg', isCfg, old => {
    was = old?.mode === 'auto'
    return was ? { mode: 'log' as const, back: 0 } : undefined
  })
  if (!was) return
  const held = S.held
  S.held = []
  S.did[3] += held.length
  taking(held)
  await keep($)
  await add($, gaveUp(held))
  await returned($, now, r)
  await waited($, $.store.delete('say'))
  $.ui.toast(S.w.trustBack('news'))
}

/** Inside the running turn, else as a turn, seldom. It is the answer Claude waits for, not a letter of Rubaduck's
 * own: it takes none of the turns of its own, only the pause between them. It is gone once it has entered. */
export async function tell($: EngineInterface): Promise<void> {
  // Not behind `posting`: a note with no answer holds no other word.
  await note($)
  if (posting) return
  posting = true
  try {
    // Those the news holds and those it would not take.
    let kept: string[] = []
    let own: string[] = []
    let all: string[] = []
    const gather = async () => {
      // Less what is on its way, as it was before the news is read: an answer may come meanwhile.
      const flying = [...S.flying]
      const held = await waited($, read($, news)).catch(() => [] as string[])
      kept = without(held, flying)
      own = without(S.unsaid, without(flying, held))
      all = [...kept, ...own]
    }
    const said = async () => {
      S.unsaid = without(S.unsaid, own)
      if (kept.length > 0) await waited($, update($, news, x => without(x, kept)))
    }
    // Sent once: held till the engine answers, however long, for a wait that ends does not end the call.
    const send = (words: string[], answer: Promise<unknown>, isTurn: boolean) => {
      S.flying.push(...words)
      if (isTurn) S.turning = true
      void answer.catch(() => undefined).finally(() => {
        S.flying = without(S.flying, words)
        if (isTurn) S.turning = false
      })
    }
    await gather()
    if (all.length === 0) return
    const now = await minutes($)
    if (now - refused < 1) return
    const { busy } = await getMe($)
    const win = await known($, now).catch(() => undefined)
    const r = win?.r ?? 0
    const before = await waited($, read($, wakes))
    const used = Math.abs(before.r - r) <= SAME ? before.n : 0
    // After the last word of the queue nothing more begins a turn: it is read with the next request.
    if (!busy && used > WORDS) {
      send(all, append($, all.join('\n')).then(said, () => void (refused = now)), false)
      return
    }
    // One turn of its own is asked for at a time: the next is counted by its answer.
    if (!busy && (S.turning || now - S.woke < WAKE)) return
    // Past the last step nothing is told till the reset.
    if (win !== undefined && now < win.r && win.p >= SHUT) return
    const last = !busy && used === WORDS
    if (last && !all.some(x => x.includes(GAVE_UP))) {
      await giveUp($, now, r)
      await gather()
    }
    send(all, submit($, all.join('\n'), busy).then(async taken => {
      if (!taken) return void (refused = now)
      if (!busy) {
        S.woke = Math.max(S.woke, now)
        await waited($, update($, wakes, w => (w.r > r + SAME ? w : { r, n: Math.max(Math.abs(w.r - r) <= SAME ? w.n : 0, used + 1) })))
      }
      await said()
    }), !busy)
  } finally {
    posting = false
  }
}

/** Says that the session stands with room and open tasks. It starts nothing: the person is told,
  * and in `auto` Claude inside a running turn. */
export async function remind($: EngineInterface, how: Cfg, now: number, free: boolean, reset: number, past: number): Promise<void> {
  const plan = await getPlan($)
  if (!free || plan.path === '') {
    idle = 0
    return
  }
  if (idle === 0) idle = now
  if (now - idle < IDLE || (plan.at > 0 && now - plan.at < APART)) return
  const file = await readPlan($, plan.path)
  if (file === undefined) return
  if (file.hash !== plan.hash) {
    // Agreeing to the new list is the person's word.
    if (plan.asked) return
    await setPlan($, x => ({ ...x, asked: true, at: now }))
    return $.ui.toast(S.w.planChanged)
  }
  if (file.open === 0) return
  // The same plan, as far done, in the same window: nothing new to say.
  const said = reset > 0 ? `after ${reset} ${file.open}` : `${file.open} ${past}`
  if (said === plan.said) return
  // The word after the reset, before a reading, was the new window's, for as many open tasks.
  const first = reset === 0 && plan.said.startsWith('after ') && plan.said.endsWith(` ${file.open}`)
  await setPlan($, x => ({ ...x, asked: false, said, at: first ? x.at : now }))
  if (first) return
  if (reset > 0) return $.ui.toast(S.w.planReset(file.open))
  $.ui.toast(S.w.planWaits(file.open))
  // Out of turns, the toast has told it.
  if (how.mode === 'auto' && (await getMe($)).busy && (await turnFor($, (await known($, now))?.r ?? 0, false))) {
    // In the last step of a turn it may begin the next one: `turn.start` tells.
    S.nudged = nudge(file.open, plan.path)
    void submit($, S.nudged, true).then(async taken => {
      if (!taken) await setPlan($, x => ({ ...x, said: plan.said }))
    }).catch(() => undefined)
  }
}

/** A turn begins; with the reminder in it, it is one of Rubaduck's own. */
export async function began($: EngineInterface, text: string): Promise<void> {
  if (S.nudged === '' || !text.includes(S.nudged)) return
  S.nudged = ''
  S.did[2] += 1
  S.woke = await minutes($)
  await turnFor($, (await known($, S.woke))?.r ?? 0)
}

/** Names of tasks a conversation waits for and never will get: kept with it, to be told when it goes on. Another
 * conversation of the same process may still hold them in memory, so they say whose they are. */
async function leftNames($: EngineInterface, of: string): Promise<string[]> {
  const left = (await waited($, $.state.get({ plugin: 'rubaduck', key: 'left' } as const))).value
  return left?.of === of ? left.names : []
}
async function keepLeft($: EngineInterface, of: string, names: string[]): Promise<void> {
  await waited($, $.state.set({ plugin: 'rubaduck', key: 'left' } as const, { of, names }, { lasts: 'transcript' }))
}
async function say($: EngineInterface, names: string[]): Promise<void> {
  await append($, leftBehind(names))
}

/** The conversation goes on: what it was left with is told, once. A `/resume` inside the process brings no
 * `session.start`, so each turn asks. */
export async function resumed($: EngineInterface): Promise<void> {
  if ((await waited($, $.state.get({ plugin: 'rubaduck', key: 'left' } as const))).value === undefined) return
  const of = await waited($, $.session.id())
  const names = await leftNames($, of)
  if (names.length === 0) return
  await say($, names)
  await keepLeft($, of, [])
}

/** The session ends, and its queue with it: the person is told now, or at the next start; Claude now when the plugin
 * alone goes, else when the conversation `of` goes on, after `/clear` too. */
export async function leave($: EngineInterface, reason: string, of: string): Promise<void> {
  const isCleared = reason === 'clear'
  const gone = S.held.length
  if (gone > 0) {
    const names = S.held.map(x => x.what)
    const later = async () => keepLeft($, of, [...(await leftNames($, of)), ...names])
    if (reason === 'unload') await say($, names).catch(later).catch(() => undefined)
    else await later().catch(() => undefined)
    taking(S.held)
    S.held = []
    await keep($)
    // A queue lost under `auto` speaks against it.
    if ((await settings($).catch(() => undefined))?.mode === 'auto') await lose($, gone)
    if (isCleared) {
      S.did[3] += gone
      $.ui.toast(S.w.lost(gone))
    } else {
      await swap($, 'win', isWin, x => x && { ...x, did: plus(x.did, [0, 0, 0, gone], 1) })
      await swap($, 'lost', isCount, x => (x ?? 0) + gone)
    }
  }
  S.unsaid = []
  S.notes = []
  await waited($, update($, news, () => []))
}
