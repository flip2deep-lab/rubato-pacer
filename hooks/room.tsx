// The ducks on screen: who is drawn, the line at the bottom and the room above the prompt. The drawing is ducks.ts.
// Every time and size here is chosen by the project.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, MatchedEvent, RenderElement } from 'claude-code'

import type { Herd } from '../types'
import { codeOf } from './about'
import { CELL, fitting, scene } from './ducks'
import type { Duck, Flock, Kind } from './ducks'
import { isBeat } from './shape'
import { S, getMe } from './state'
import type { All } from './state'
import { load } from './store'
import type { Words } from './words'

const herd = atom({ plugin: 'rubaduck', key: 'herd' } as const, null as Herd | null, { shape: 'herd-1' })

/** Minutes a finished or failed duck stays. */
const STAYS = 1
/** The most an `Svg` takes. */
const SOURCE = 131_072
const KINDS: readonly Kind[] = ['opus', 'sonnet', 'haiku', 'fable']
const ALIVE: Record<string, Duck['s']> = { pending: 'arrived', running: 'working', waiting: 'waiting' }
const OVER: Record<string, Duck['s']> = { completed: 'done', failed: 'failed' }

/** The age by the model; one not known is the ordinary duck. */
export const kindOf = (model: string | undefined): Kind => KINDS[Math.floor(codeOf(model) / 10000) - 1] ?? 'sonnet'
const many = (n: number, s: Duck['s']): Duck[] => Array.from({ length: Math.max(0, n) }, () => ({ k: 'sonnet', s }))
const live = (d: Duck) => d.till === undefined

/** This session's agents seen at work, and those of them that have just ended. */
const seen = new Map<string, Kind>()
const gone = new Map<string, Duck & { till: number }>()

async function ownAgents($: EngineInterface, now: number): Promise<{ agents: Duck[]; over: Duck[] }> {
  const list = await $.agent.list()
  const agents: Duck[] = []
  for (const x of list) {
    const s = ALIVE[x.status]
    const k = kindOf(x.model)
    if (s !== undefined) {
      agents.push({ k, s })
      seen.set(x.id, k)
      gone.delete(x.id)
      continue
    }
    // A stopped one leaves with no mark; one never seen at work ended before we looked.
    const over = OVER[x.status]
    const was = seen.get(x.id)
    if (over !== undefined && was !== undefined) gone.set(x.id, { k: was, s: over, till: now + STAYS })
    seen.delete(x.id)
  }
  for (const [id, d] of gone) if (d.till <= now) gone.delete(id)
  return { agents, over: [...gone.values()] }
}

/** Makes the agents as many as were counted: a mark may have changed since. */
export function fit(flock: readonly Flock[], total: number): void {
  let over = flock.reduce((n, q) => n + q.agents.length, 0) - total
  for (let i = flock.length - 1; i >= 0 && over > 0; i--) {
    const cut = Math.min(over, flock[i]!.agents.length)
    flock[i]!.agents.length -= cut
    over -= cut
  }
  if (over < 0) flock[0]!.agents.push(...many(-over, 'working'))
}

/** Every session and its agents, to the numbers the text says: `K` sessions, `M` agents. */
async function gather($: EngineInterface, all: All, now: number): Promise<Flock[]> {
  const me = await getMe($)
  const own = await ownAgents($, now)
  // Agents of workflows, which the list leaves out.
  own.agents.push(...many(all.here - own.agents.length, 'working'))
  own.agents.length = Math.min(own.agents.length, all.here)
  const flock: Flock[] = [{ state: me.busy || all.here > 0 ? 'work' : 'sleep', agents: own.agents }]
  // The look has judged the marks: what it did not count as it stands is drawn unseen, with no agents.
  for (const key of [...all.fresh].sort()) {
    const beat = await load($, key, isBeat)
    if (beat === undefined || flock.length >= all.sessions) continue
    // Of another session only the counts are known.
    const agents = [...many(beat.n, 'working'), ...many(beat.still ?? 0, 'waiting')]
    flock.push({ state: beat.m > 0 || agents.length > 0 ? 'work' : 'sleep', agents })
  }
  while (flock.length < all.sessions) flock.push({ state: 'unseen', agents: [] })
  fit(flock, all.n + all.still)
  flock[0]!.agents.push(...own.over)
  return flock
}

/** Kept only when something changed: a drawing is made anew for a change of state, not by the clock. */
async function set($: EngineInterface, next: Herd): Promise<void> {
  if (JSON.stringify(await read($, herd)) !== JSON.stringify(next)) await update($, herd, () => next)
}

async function wanted($: EngineInterface): Promise<boolean> {
  return ((await $.store.get('room')) as { on?: unknown } | undefined)?.on !== false
}

/** What a look found, for the drawings. What fails here does not fail the look. */
export async function gathered($: EngineInterface, all: All, now: number): Promise<void> {
  try {
    const flock = await gather($, all, now)
    await set($, {
      flock, here: all.here, all: all.n + all.still, sessions: all.sessions, unseen: all.unseen,
      room: await wanted($), asked: S.waiting,
    })
    const ends = flock[0]!.agents.flatMap(d => (d.till === undefined ? [] : [d.till]))
    if (ends.length > 0) $.clock.after((Math.max(...ends) - now) * 60_000 + 1_000, () => void leave($).catch(() => undefined))
  } catch {
    await update($, herd, () => null).catch(() => undefined)
  }
}

/** The time of a finished duck is out. */
async function leave($: EngineInterface): Promise<void> {
  const now = (await $.clock.now()) / 60_000
  const kept = await read($, herd)
  if (kept === null) return
  await set($, { ...kept, flock: kept.flock.map(q => ({ ...q, agents: q.agents.filter(d => d.till === undefined || d.till > now) })) })
}

/** `/rubaduck forget` */
export async function herdGone($: EngineInterface): Promise<void> {
  seen.clear()
  gone.clear()
  await update($, herd, () => null)
}

/** `/rubaduck room on|off` */
export async function setRoom($: EngineInterface, on: boolean): Promise<void> {
  await $.store.set('room', { on })
  const kept = await read($, herd)
  if (kept !== null) await set($, { ...kept, room: on })
}

/** The numbers beside the ducks; every duck drawn or under «+N» is one of them. */
export function tale(kept: Herd, w: Words): string {
  const ducks = kept.flock.flatMap(q => q.agents)
  const of = (s: Duck['s']) => ducks.filter(d => !live(d) && d.s === s).length
  const [done, failed] = [of('done'), of('failed')]
  return [w.crew(kept.here, kept.all, kept.sessions, kept.unseen), done > 0 ? w.ducksDone(done) : '', failed > 0 ? w.ducksFailed(failed) : '']
    .filter(x => x !== '').join(' · ')
}

/** The drawing at a height, never wider than `most` pixels and never lower than `least`; null, when it cannot be had:
 * then the text stands alone. */
export function picture(flock: readonly Flock[], room: boolean, height: number, most = Infinity, least = 0, draw = scene) {
  try {
    let source = draw(flock, { room, height })
    let width = Number(/ width="([\d.]+)"/.exec(source)![1])
    if (width > most) {
      height = Math.floor((height * most) / width)
      if (height < least) return null
      source = draw(flock, { room, height })
      width = Number(/ width="([\d.]+)"/.exec(source)![1])
    }
    return source.length > SOURCE ? null : { source, width, height }
  } catch {
    return null
  }
}

/** The ducks on the top edge of the prompt, straight on the chat's own ground, in the desktop app. They move nothing. */
export async function perch($: EngineInterface, e: MatchedEvent<'ui.render', { component: 'BesidePrompt' }>, below: RenderElement) {
  const kept = await read($, herd)
  if (kept === null || !kept.room || e.surface !== 'desktop') return below
  const { floatColumns, floatRows, maxColumns } = e.props
  const rows = 24 * CELL.y
  // The prompt is in the middle of the chat and at most some 100 columns wide; as much is free on its left as on its right.
  const fit = floatRows < rows ? null : fitting(kept.flock, Math.min(100, floatColumns - 2 * maxColumns) - 6)
  if (fit === null) return below
  const { Box, Client } = $.ui.resolve(e)
  // This cell begins 10 px to the right of the prompt; three columns back is clear of its round corner.
  // What other plugins put here the app itself draws beside this.
  return (
    <Box width={0}>
      <Box position="absolute" anchor="above" right={3} width={fit.columns} height={rows}>
        <Client key="ducks" module="./perch.tsx" props={{ flock: kept.flock, most: fit.most }} width={fit.columns} height={rows} />
      </Box>
    </Box>
  )
}

/** The line at the bottom: the app's footer. Elsewhere the status line says it all in text. */
export async function footer($: EngineInterface, e: MatchedEvent<'ui.render', { component: 'SessionMode' }>, below: RenderElement) {
  const kept = await read($, herd)
  if (kept === null || e.surface === 'terminal') return below
  const text = tale(kept, S.w)
  if (e.surface !== 'desktop') {
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box gap={1}>
        <Text dimColor>{text}</Text>
        {below}
      </Box>
    )
  }
  const { Box, Svg, Text } = $.ui.resolve(e)
  // The ducks are on the prompt, else here; a narrow window has no room for 18 px.
  const art = kept.room ? null : picture(kept.flock, false, (e.viewport?.columns ?? Infinity) < 100 ? 16 : 18)
  return (
    <Box gap={1} alignItems="center">
      {art && <Box flexShrink={0}><Svg source={art.source} width={art.width} height={art.height} alt={text} /></Box>}
      <Text dimColor wrap="truncate-end">{text}</Text>
      {below}
    </Box>
  )
}

/** The room above the prompt, in VS Code: it has neither the prompt's edge nor a line at the bottom. `asks`: a question
 * or an offer stands there, and is more important. */
export async function room($: EngineInterface, e: MatchedEvent<'ui.render', { component: 'AbovePrompt' }>, below: RenderElement, asks: boolean) {
  const kept = await read($, herd)
  if (kept === null || e.surface === 'terminal' || e.surface === 'desktop') return below
  const text = tale(kept, S.w)
  if (e.surface === 'vscode') {
    const { Box, Svg, Text } = $.ui.resolve(e)
    const quiet = asks || kept.asked || !kept.room || e.props.bodyColumns < 50 || !kept.flock.some(q => q.agents.length > 0)
    // About 7 px a cell.
    const art = quiet ? null : picture(kept.flock, true, 20, e.props.bodyColumns * 7, 14)
    return (
      <Box flexDirection="column">
        {below}
        {art && <Svg source={art.source} width={art.width} height={art.height} alt={text} />}
        <Text dimColor>{text}</Text>
      </Box>
    )
  }
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      {below}
      <Text dimColor>{text}</Text>
    </Box>
  )
}
