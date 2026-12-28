import type { EngineInterface } from 'claude-code'

/** Answers of the engine so far: while they still come, a long wait is a slow one and not a stuck one. */
export const heard = { n: 0 }

/** Changes one key while nobody else wrote it, three tries. What `check` refuses is put aside as `<key>.bad`;
 * `change` answers undefined to leave the key. */
export async function swap<T>(
  $: EngineInterface,
  key: string,
  check: (x: unknown) => x is T,
  change: (old: T | undefined) => T | undefined,
): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const held = await $.store.get(key, { isVersioned: true })
    heard.n += 1
    const next = change(check(held.value) ? held.value : undefined)
    if (next === undefined) return true
    if (held.value !== undefined && !check(held.value)) await $.store.set(`${key}.bad`, held.value)
    if ((await $.store.set(key, next, { ifVersion: held.version })).isSet) return true
  }
  return false
}

export async function load<T>($: EngineInterface, key: string, check: (x: unknown) => x is T): Promise<T | undefined> {
  const value = await $.store.get(key)
  heard.n += 1
  return check(value) ? value : undefined
}
