export type Me = { id: string; busy: boolean }

declare module 'claude-code' {
  interface PluginState {
    rubato: { me: Shaped<Me> }
  }
}
