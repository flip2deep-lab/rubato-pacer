// Agents that wait for room. Their tasks stay in this session's memory and are never stored.
import type { Held } from '../types'

/** What the engine adds to a call; the rest is the call as Claude made it. */
const OWN = ['tool', 'tool_use_id', 'agentId', 'requestMeta', 'consent']
/** Minutes a place is kept for an agent on its way. */
export const PLACE = 1
/** Minutes a call let through keeps its place with no answer; chosen by the project. */
export const LAUNCH = 60

/** Places taken by agents not yet seen running: minute, session. */
export type Places = [number, string][]
export const isPlaces = (x: unknown): x is Places =>
  Array.isArray(x) && x.every(q => Array.isArray(q) && typeof q[0] === 'number' && typeof q[1] === 'string')

export const bare = (e: object) => Object.fromEntries(Object.entries(e).filter(([k]) => !OWN.includes(k)))

/** Takes a place if one is free: `room` is what fits beyond the agents running. */
export function take(old: Places | undefined, id: string, now: number, room: number): Places | undefined {
  const live = (old ?? []).filter(x => now - x[0] < PLACE && x[0] <= now + PLACE)
  return live.length < room ? [...live, [now, id]] : undefined
}
/** Gives back the session's oldest place: its agent runs and is counted. */
export function give(old: Places | undefined, id: string): Places | undefined {
  const i = (old ?? []).findIndex(x => x[1] === id)
  return i < 0 ? undefined : old!.filter((_, k) => k !== i)
}

/** A plain new background agent: one with a name may be written to at once. */
export const plain = (e: Record<string, unknown>) =>
  e.run_in_background !== false && e.subagent_type !== 'fork' && e.isolation !== 'remote' && e.resume === undefined && e.name === undefined

// What Claude reads.
export const QUEUED =
  'Not an error. Rubaduck queued this agent to keep the usage limit on pace and will start it itself, unchanged, when there is room. ' +
  'Do not call Agent again for this task and do not do the task yourself. Its report arrives as a normal task notification. Go on with other work, or end your turn.'
export const TWIN =
  'Not an error. Rubaduck already holds exactly this call: it runs once and reports once, so do not wait for a second report. ' +
  'If you meant two independent agents, call again with a different description for each.'
const list = (all: Held[]) => all.map(x => `"${x.what}"`).join(', ')
/** `week`: the minute the spent week resets, or null. */
export const tooLong = (all: Held[], week: number | null) =>
  `Rubaduck: these queued agents waited too long for room and were not started: ${list(all)}. They are off the queue.` +
  (week === null ? '' : ` The weekly usage limit is nearly used up and resets at ${new Date(week * 60_000).toISOString().slice(0, 16)}Z.`) +
  ' Decide whether each is still needed; if so, call Agent again.'
export const failed = (x: Held, why: string) =>
  `Rubaduck: the queued agent "${x.what}" could not be started: ${why.slice(0, 300)}. It is off the queue and will not be tried again.`
/** The last word of the queue: its tasks have not started again and again. */
export const GAVE_UP = 'it has stopped queueing'
export const gaveUp = (held: Held[]) =>
  `Rubaduck: queued agents have again and again failed to start or waited too long, so ${GAVE_UP} and turned the mode to log.` +
  (held.length === 0 ? '' : ` Still queued and not started, now off the queue: ${list(held)}.`) +
  ' Call Agent yourself for whatever of this is still needed.'
/** Said once for what the session closed on, or the plugin was turned off with. */
export const leftBehind = (names: string[]) =>
  `Rubaduck: these queued agents were never started and will not be, the plugin or the session having stopped: ${names.map(x => `"${x}"`).join(', ')}. ` +
  'No report of theirs is coming. Call Agent again for any still needed.'
export const dropped = (x: Held) =>
  `Rubaduck: the user removed the queued agent "${x.what}". It will not run. Do not start it again unless the user asks.`
export const nudge = (open: number, path: string) =>
  `Rubaduck: no agents are at work and the usage limit has room. The plan the user agreed to, ${path}, has ${open} open tasks. ` +
  'If some are independent and can be handed to agents now, do so; start nothing the plan does not hold. Else ignore this.'
