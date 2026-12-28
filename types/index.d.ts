export type Me = { id: string; busy: boolean; ended?: number } // `ended`: the minute the last turn ended
/** The agreed plan of this session: `path` is empty while none was named. */
export type Plan = { path: string; hash: number; asked: boolean; said: string; at: number }
/** `wait`: minutes from `t` it may wait. */
export type Held = { what: string; t: number; wait?: number; input: Record<string, unknown> }

/** What this session was last told by the steps and about the week: `r` and `said` the window and the step,
 * `week`, `out` the weekly reset a request and a date were given for, `toast` the window of the last forecast. */
export type Said = { r: number; said: number; full: boolean; week: number; out: number; toast: number; from?: number }
/** Turns of its own the word of queued tasks has taken in the window of `r`. */
export type Wakes = { r: number; n: number }

/** Tasks of the queue never started, and the id of the conversation that waits for them. */
export type Left = { of: string; names: string[] }

export type Kind = 'haiku' | 'sonnet' | 'opus' | 'fable'
export type State = 'arrived' | 'working' | 'waiting' | 'done' | 'failed'
/** `till`: the minute a finished one leaves. */
export type Duck = { k: Kind; s: State; till?: number }
export type Flock = { state: 'work' | 'sleep' | 'unseen'; agents: Duck[] }

/** The ducks of the last look: the flock and the numbers said beside it; `asked`: a question stands. */
export type Herd = {
  flock: Flock[]
  here: number; all: number; sessions: number; unseen: number
  room: boolean; asked: boolean
}

declare module 'claude-code' {
  interface PluginState {
    rubaduck: { me: Shaped<Me>; held: Shaped<Held[]>; plan: Shaped<Plan>; steps: Shaped<Said>; news: Shaped<string[]>; wakes: Shaped<Wakes>; left: Left; slow: Shaped<boolean>; offer: Shaped<boolean>; herd: Shaped<Herd | null> }
  }
}
