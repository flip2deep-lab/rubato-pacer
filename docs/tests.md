# Tests

[Back to the README](../README.md)

Rubaduck is tested in Claude Code’s own plugin kit, with a made-up clock, made-up limits and made-up agents. Nothing here is a measurement of real use.

## Simulated windows

The generator is [`hooks/stress.ts`](../hooks/stress.ts). It plays a conversation that comes and goes, agents that run from 4 minutes to 3 hours, prices that differ from agent to agent and from window to window, and a usage percent that is told late. There are always more tasks than fit. The plugin runs unchanged in `auto`.

For each of the four settings on the [front page](../README.md#how-far-it-is-proven), 60 runs were made with different random numbers. In each, 3 windows went to learning the prices and the next 10 were counted: 600 windows a setting, 2,400 in all. No queued task was lost, none was started twice, and the ceiling was never passed.

These runs were made once, before 0.3.1, with this generator, outside the test kit, which ends a file after ten minutes. The tests in the repository play fewer windows: one a setting in the quick set, and in the full one 40 or 50 for 50% and 120 for 92% with 7 agents. So they repeat the method, not these numbers.

## What else is tried

| Case | Result |
|---|---|
| 200 agents asked for at once | never more than 5 at work; no task lost or started twice |
| 20 sessions at once, some asleep | never more than 5 at work; no task lost or started twice |
| the same, 20 sessions for 4 hours, in 200 worlds with calls answered within 5 ms and 200 within 300 ms, a separate run | never more than 5 at work in any of the 400 |
| nine agents always at work past the queue, 301 windows, a separate run | the limit ran out in 299; in 298 of those, Claude was asked to save at least 25 minutes before |
| six agents always at work past the queue, 301 windows, a separate run | the limit ran out in 180; in 11 of those, without a request to save |
| each call to Claude Code fails | a new agent still starts or waits in the queue |
| one call to Claude Code, not the start of an agent, silent or late for 30 minutes, each in turn | the queue goes on within 5 minutes after; no task lost or started twice |

## Not tried

- `auto` against real windows, and a comparison of windows with and without Rubaduck.
- Windows and macOS.

## Run them yourself

See [contributing](../CONTRIBUTING.md#tests).
