// Agents that wait for room. Their tasks stay in this session's memory and are never stored.
import type { Held } from '../types'

/** What the engine adds to a call; the rest is the call as Claude made it. */
const OWN = ['tool', 'tool_use_id', 'agentId', 'requestMeta', 'consent']
/** Minutes a task may wait before Claude is asked whether it is still wanted. */
export const PATIENCE = 60
/** Minutes a place is kept for an agent on its way. */
const PLACE = 1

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

/** Nothing that makes a call something else than a new background agent. One with a name may be written to
 * right away, so it has to be there. */
export const plain = (e: Record<string, unknown>) =>
  e.run_in_background !== false && e.subagent_type !== 'fork' && e.isolation !== 'remote' && e.resume === undefined && e.name === undefined

// What Claude reads.
export const QUEUED =
  'Not an error. Rubato queued this agent to keep the usage limit on pace and will start it itself, unchanged, when there is room. ' +
  'Do not call Agent again for this task and do not do the task yourself. Its report arrives as a normal task notification. Go on with other work, or end your turn.'
export const TWIN =
  'Not an error. Rubato already holds exactly this call: it runs once and reports once, so do not wait for a second report. ' +
  'If you meant two independent agents, call again with a different description for each.'
const list = (all: Held[]) => all.map(x => `"${x.what}"`).join(', ')
export const tooLong = (all: Held[]) =>
  `Rubato: these queued agents waited over ${PATIENCE} minutes for room and were not started: ${list(all)}. They are off the queue. Decide whether each is still needed; if so, call Agent again.`
export const failed = (x: Held, why: string) =>
  `Rubato: the queued agent "${x.what}" could not be started: ${why.slice(0, 300)}. It is off the queue and will not be tried again.`
export const dropped = (x: Held) =>
  `Rubato: the user removed the queued agent "${x.what}". It will not run. Do not start it again unless the user asks.`
export const almost = (used: number, minutes: number) =>
  `Rubato: the five-hour usage limit is at ${Math.round(used)}% and resets in ${Math.round(minutes)} minutes. Save your progress now (commit or note where you stopped), so the work can go on after the reset.`
export const nudge = (open: number, path: string) =>
  `Rubato: no agents are at work and the usage limit has room. The plan the user agreed to, ${path}, has ${open} open tasks. ` +
  'If some are independent and can be handed to agents now, do so; start nothing the plan does not hold. Else ignore this.'
