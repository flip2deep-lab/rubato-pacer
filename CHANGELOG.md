# Changelog

## 0.3.1 (2026-12-31), a test version

**New**
- README in Russian and Chinese.

**Changed**
- The desktop app has no line of Rubaduck's at the bottom any more: no counts, no ducks there, no status line. The ducks stay on the edge of the prompt, `/rubaduck` gives the numbers, and `room off` now only takes the ducks away. A terminal and VS Code are as before.

**Fixed**
- A Claude Code that stopped answering inside a look or a start from the queue left the queue standing until a restart. Every such wait now ends, and the queue goes on once Claude Code answers again.
- A rare extra agent: a session that fell asleep right after starting an agent stopped holding its place after two minutes.
- A word for Claude that another plugin's hook refused was taken as said. It is tried again now, a minute later at the soonest.

**Not checked yet:** `auto` against real windows, Windows, macOS. See [tests](docs/tests.md).

## 0.3.0 (2026-12-28), a test version

The plugin has a new name: **Rubaduck**, formerly Rubato. The command is `/rubaduck`. The record of the earlier version is not carried over.

**New**
- Agents and sessions are counted across all sessions: `here 2 · all 4 · sessions 3`, and `unseen` for a session whose agents are not known.
- Ducks: sessions and agents stand on the edge of the prompt, or in the bottom line (`/rubaduck room on|off`).
- In `auto`, before the limit runs out, Claude is asked to save the work and then to stop what will not finish. After the reset it is asked once to continue.
- `auto` is offered after 3 windows with a good forecast, and goes back to `log` by itself when something goes wrong.
- A date for the week: when it would reach its stop before its reset.
- `/rubaduck share [file]`: numbers only, to attach to a report.
- On a Claude Code older than 2.1.333, one line asks to update.

**Changed**
- The week no longer lowers the goal of a window. At the weekly stop (98%) no new agents begin, as before.
- A queued task waits until the reset plus an hour, 6 hours at most, not one hour.
- Nothing of the queue goes into a used up five-hour limit but by `/rubaduck run`, which says so.
- `/rubaduck report` holds a window that the full week cut short against the goal for the share of its time the week was below the stop.
- `make check`, `mvn verify` and `pnpm -r test` are recognised as tests.
- The advice "commands take much longer than usual" is gone.

**Fixed**
- A queued task does not start twice after a failure and a reload.
- Once a window has reached its goal, no queued agent begins until the reset, also when the last number is old.
- Claude is told of tasks that never started, also after `/resume` or `/clear`.
- A call of Claude Code that gets no answer no longer hangs a new agent for good.

**Not checked yet:** `auto` against real windows, Windows, macOS. See [tests](docs/tests.md).

## Earlier test versions, under the name Rubato

- **0.2.0** (2026-12-25): the report, `waiting for tests`, a shorter status line, the last advice in the store file.
- **0.1.1 to 0.1.3** (2026-12-24): the plan reminder; fixes of late readings and of advice near the reset.
- **0.1.0** (2026-12-23): the record of windows, prices of work, the forecast, the three modes, English, Russian and Chinese.
