import type { EngineInterface } from 'claude-code'

/**
 * Reads, changes and writes one key while nobody else wrote it; three tries, then lets it go.
 * What `check` refuses is treated as unset and put aside as `<key>.bad`: it may be from another version.
 * `change` answers undefined to leave the key as it stands.
 */
export async function swap<T>(
  $: EngineInterface,
  key: string,
  check: (x: unknown) => x is T,
  change: (old: T | undefined) => T | undefined,
): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const held = await $.store.get(key, { isVersioned: true })
    const next = change(check(held.value) ? held.value : undefined)
    if (next === undefined) return true
    if (held.value !== undefined && !check(held.value)) await $.store.set(`${key}.bad`, held.value)
    if ((await $.store.set(key, next, { ifVersion: held.version })).isSet) return true
  }
  return false
}

export async function load<T>($: EngineInterface, key: string, check: (x: unknown) => x is T): Promise<T | undefined> {
  const value = await $.store.get(key)
  return check(value) ? value : undefined
}
