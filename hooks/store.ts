import type { EngineInterface } from 'claude-code'

/** Answers of the engine so far: while they still come, a long wait is a slow one and not a stuck one. */
/** `at`: what the clock said last, in milliseconds. */
export const heard = { n: 0, at: 0 }

/** Changes one key while nobody else wrote it, three tries. What `check` refuses is put aside as `<key>.bad`;
 * `change` answers undefined to leave the key. */
export async function swap<T>(
  $: EngineInterface,
  key: string,
  check: (x: unknown) => x is T,
  change: (old: T | undefined) => T | undefined,
): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const held = await waited($, $.store.get(key, { isVersioned: true }))
    const next = change(check(held.value) ? held.value : undefined)
    if (next === undefined) return true
    if (held.value !== undefined && !check(held.value)) await waited($, $.store.set(`${key}.bad`, held.value))
    if ((await waited($, $.store.set(key, next, { ifVersion: held.version }))).isSet) return true
  }
  return false
}

export async function load<T>($: EngineInterface, key: string, check: (x: unknown) => x is T): Promise<T | undefined> {
  const value = await waited($, $.store.get(key))
  return check(value) ? value : undefined
}

/** A call of the engine that never answers holds nothing up: with no answer this long, in milliseconds, the wait
 * ends. Many slow answers in a row are waited for, four minutes at the most. */
export const HANG = 8_000
export const NO_ANSWER = 'no answer from Claude Code'
export function within<T>($: EngineInterface, work: Promise<T>): Promise<T> {
  return new Promise((done, fail) => {
    let seen = heard.n
    let turns = 30
    let isOver = false
    let timer: { cancel: () => void } | undefined
    const arm = () => {
      timer = $.clock.after(HANG, () => {
        if (isOver) return
        if (heard.n === seen || turns-- === 0) return fail(new Error(NO_ANSWER))
        seen = heard.n
        arm()
      })
    }
    arm()
    void work.then(done, fail).finally(() => {
      isOver = true
      timer?.cancel()
    })
  })
}

/** The waits of looks and of the queue that have no answer yet. One watch ends them all: a timer to each call made
 * the looks several times slower. */
type Wait = { seen: number; age: number; turns: number; fail: (error: Error) => void }
const open = new Set<Wait>()
/** Milliseconds between two looks of the watch over them. */
const TICK = 30_000
/** The clock when the watch was last set, or null; the number of that setting. */
let setAt: number | null = null
let watches = 0

function watch($: EngineInterface): void {
  // A timer that was dropped is set anew once the clock has gone past it.
  if (setAt !== null && heard.at - setAt < 4 * TICK) return
  setAt = heard.at
  const mine = ++watches
  $.clock.after(TICK, () => {
    if (mine !== watches) return
    setAt = null
    for (const w of open) {
      if (++w.age < 3) continue
      if (heard.n === w.seen || w.turns-- === 0) {
        open.delete(w)
        w.fail(new Error(NO_ANSWER))
      } else {
        w.seen = heard.n
        w.age = 1
      }
    }
    if (open.size > 0) watch($)
  })
}

/** The wait of a look and of a start from the queue. Nobody stands by for them, so it is longer than a hook's: a
 * minute or so with no answer at all, under five with answers to others. The call fails then, and what is answered
 * later is dropped: a look given up does not wake to write over the next one. `agent.call` alone has no end: it
 * rightly waits for a permission as long as the person takes. */
export function waited<T>($: EngineInterface, work: Promise<T>): Promise<T> {
  return new Promise((done, fail) => {
    const w: Wait = { seen: heard.n, age: 0, turns: 3, fail }
    open.add(w)
    work.then(
      x => {
        heard.n++
        open.delete(w)
        done(x)
      },
      error => {
        open.delete(w)
        fail(error)
      },
    )
    watch($)
  })
}
