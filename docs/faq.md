# Questions

[Back to the README](../README.md)

**Does it save my limit?**
It does not make work cheaper. It decides when agents start. That this helps is shown in simulations only, see [tests](tests.md).

**Does it use tokens?**
`log` and `manual` start no model turns. `auto` can, see [how it works](how-it-works.md#turns-rubaduck-starts).

**Will it stop my agents?**
It does not stop an agent itself. Near the limit `auto` asks Claude to stop agents that will not finish in time.

**Why does an agent not wait in the queue?**
Only new background agents of the conversation wait. Resumed agents, nested agents and the other kinds listed in the README are counted while they work, but never held.

**Why did usage go above the goal?**
Running agents go on, some agents are never held, and the percent from Claude Code may lag.

**Why is there no forecast yet?**
Ten points of a window have to be spent under watch first.

**Why is `auto` not offered to me?**
It needs 3 windows with a good forecast. A window with under 15% spent does not count. You can still type `/rubaduck auto`.

**Does it continue my work after the reset?**
Claude Code can do that itself since 2.1.234. After a warning in `auto`, Rubaduck asks once to continue the saved work, and not when Claude Code does it.

**I have several sessions open.**
They share the mode, the ceiling and the count, if they use the same settings folder. A session without the plugin shows as `unseen`.

**I use two accounts on one computer.**
With one settings folder they share the record. Windows are told apart by their weekly reset.

**Can I install two copies?**
Do not. Two copies would both pace.

**Does anything leave my computer?**
No. See [privacy](privacy.md). `/rubaduck share` only shows a text; you decide whether to send it.
