export type Me = { id: string; busy: boolean }
/** The agreed plan of this session: `path` is empty while none was named. */
export type Plan = { path: string; hash: number; asked: boolean; said: string; at: number }
export type Held = { what: string; t: number; input: Record<string, unknown> }

declare module 'claude-code' {
  interface PluginState {
    rubato: { me: Shaped<Me>; held: Shaped<Held[]>; plan: Shaped<Plan> }
  }
}
