export type Me = { id: string; busy: boolean }
export type Held = { what: string; t: number; input: Record<string, unknown> }

declare module 'claude-code' {
  interface PluginState {
    rubato: { me: Shaped<Me>; held: Shaped<Held[]> }
  }
}
