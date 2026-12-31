<p align="center"><b>English</b> · <a href="README.ru.md">Русский</a> · <a href="README.zh.md">简体中文</a></p>

<h1 align="center">Rubaduck</h1>

<p align="center"><b>Keeps Claude Code’s background agents within your five-hour limit.</b><br>
See how many agents still fit, let the rest wait in a queue, and watch them work as ducks.</p>

<p align="center">
<img alt="version 0.3.1, test version" src="https://img.shields.io/badge/version-0.3.1%20test-blue">
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green"></a>
<img alt="Claude Code 2.1.333 or newer" src="https://img.shields.io/badge/Claude%20Code-2.1.333%2B-orange">
</p>

<p align="center"><a href="#install">Install</a> · <a href="#three-modes">Modes</a> · <a href="#how-far-it-is-proven">Test results</a> · <a href="docs/how-it-works.md">How it works</a> · <a href="docs/faq.md">FAQ</a> · <a href="CHANGELOG.md">Changelog</a></p>

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/ducks-dark.svg">
  <img alt="A drawing of the prompt in the desktop app with the ducks standing on it: 3 sessions and 4 agents" src="docs/ducks-light.svg" width="640">
</picture></p>

> [!NOTE]
> **This is a test version.** It is built to work as described here, and its tests pass. `auto` has not been checked against real use yet. That is why Rubaduck starts in `log`: until you choose more, it only records and holds nobody.

## Why

Start many agents, and the five-hour limit may run out in the middle of a task. Start few, and the window may end half used. Rubaduck learns what an hour of your agents costs and tells how many still fit until the reset. In `auto` it also holds the ones that do not fit and starts them later.

It is for people with a Claude plan that has a five-hour limit, such as Pro or Max, whose Claude Code runs background agents.

## What you get

- **A line with the counts, in a terminal and VS Code:** `here 2 · all 4 · sessions 3`, the agents in this session and in all, and the open sessions. In a terminal, in `manual` and `auto`, it begins with the limit, used now and forecast at the reset: `40% → 85% at reset`. The desktop app has no such line: it has the ducks, and `/rubaduck` gives the numbers.
- **Advice with its reason:** how many more agents fit, or why to add none.
- **A queue in `auto`:** a new background agent that does not fit waits. Rubaduck starts it later, unchanged.
- **A word before the limit:** in `auto`, while agents work, Claude is asked to save the work when the forecast says the limit will run out.
- **A date for the week:** when the week would reach its stop (98%) at the pace of the last day, if that is before its reset.
- **Ducks:** each session is a duck with a band on its wing, and its agents stand beside it. In the desktop app they stand on the edge of the prompt, in VS Code above it; a terminal shows text only.

`≈` marks what Rubaduck estimated itself; the forecast after `→` in the status line is its estimate too.

## Install

You need Claude Code **2.1.333 or newer**. Copy `<owner>/<repo>` from the address of this page:

```
/plugin install rubaduck --marketplace <owner>/<repo>
```

In a terminal: `claude plugin install rubaduck --marketplace <owner>/<repo>`.

Then start a new session. Rubaduck speaks English; for Russian or Chinese add `--config language=ru` or `--config language=zh` to the terminal command. On an older Claude Code the plugin stays off and one line asks you to update.

Coming from Rubato, the earlier name of this plugin? Remove it first with `claude plugin uninstall rubato@rubato`, because two copies would both pace. Its record is not carried over: Rubaduck learns anew.

## The first minute

Start a new session. Rubaduck is in `log` mode: it records and holds nobody, and it starts no model turn. A terminal and VS Code show `here 0 · all 0 · sessions 1`; the desktop app shows a sleeping duck on the prompt. Type `/rubaduck`:

```
Rubaduck: log (records only)
Five-hour window: 4% used, resets in 5 h 00 min
Week: 30% used
Learning what work costs here: no advice until ten points of a window are spent under watch.
Agents: here 0 · all 0 · sessions 1
Auto will be offered after 3 more windows with a good forecast.
```

Before the first answer of the session Claude Code reports no usage, and `/rubaduck` says so.

## Three modes

| Mode | What Rubaduck does | Model turns it starts |
|---|---|---|
| `/rubaduck log` | records only (the first mode) | none |
| `/rubaduck manual` | advises, holds nobody | none |
| `/rubaduck auto` | queues new background agents that do not fit, starts them when they do | a few; they spend the limit |

One mode holds for all sessions of one settings folder. `/rubaduck` in `auto`, from the test bench (made-up numbers):

```
Rubaduck: auto
Five-hour window: 40% used, resets in 2 h 56 min
Week: 30% used
At this pace: ≈85% ± 11 at the reset (goal 92%)
Agents: here 1 · all 1 · sessions 1
Agents that fit now: ≈1
Add no agents: ≈85% at the reset, one more would pass the goal of 92%
Waiting: 3
  1. review the parser (for 1 min)
  2. write tests for the loader (for 1 min)
  3. update the docs (for 1 min)
Turns Rubaduck itself started in this window: 0
```

`auto` is offered, with a button above the prompt, once the forecasts held for 3 windows. You can also turn it on yourself. It goes back to `log` by itself when something goes wrong, and says why: see [troubleshooting](docs/troubleshooting.md#back-to-log).

**What waits and what does not.** Only new background agents of the conversation wait. Agents in the foreground, forks, remote agents, agents with a name, agents resumed by a message, agents started by other agents, workflows or plugins, and runs with `claude -p` are never held. The queue lives in its session: closing the session loses it, and you are told.

**Running agents.** Rubaduck does not stop an agent itself. Near the limit, `auto` asks Claude to save the work and to stop agents that will not finish in time.

Claude Code itself (since 2.1.234) can continue a session after the limit resets. That is not a feature of this plugin.

## Commands

| Command | What it does |
|---|---|
| `/rubaduck` | what is used, how many agents run, what waits |
| `/rubaduck report` | the record so far: windows by mode, forecast error (reckoned over the hours then really worked), what the queue did |
| `/rubaduck pause [minutes]` | let the queue go and hold nobody for a while (60 minutes if not said) |
| `/rubaduck run N`, `/rubaduck drop N` | start or remove one queued agent |
| `/rubaduck plan <file>`, `/rubaduck plan off` | name the task list you agreed to, to be reminded of it; let it go |
| `/rubaduck chart` | what was left at each reset |
| `/rubaduck room on` or `off` | the ducks in the desktop app and VS Code; `off` takes them away |
| `/rubaduck share [file]` | numbers only, to attach to a report; nothing is sent |
| `/rubaduck forget` | erase what Rubaduck has stored |

A used up five-hour limit holds the queue till its reset against all but `run`.

Settings (`claude plugin configure rubaduck@rubaduck` lists them): goal at the reset, 92% (50 to 99); most agents at once, 5 (0 to 64); weekly stop, 98%; language, `en`, `ru` or `zh`.

## How far it is proven

| What | State |
|---|---|
| Tests | all 698 pass on Claude Code 2.1.333 and 2.1.358, Linux |
| Simulated windows | 2,400, results below |
| `log` and `manual` | used live in the earlier versions, on Linux |
| `auto`, compared with real windows | **not yet** |
| Windows and macOS | **not tried yet** |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/simulated-dark.svg">
  <img alt="Simulated five-hour windows, 600 for each of three settings: percent of the limit used at the reset. The numbers are in the table below" src="docs/simulated-light.svg" width="872">
</picture>

The plugin’s own code ran against made-up work, with the reported percent some minutes behind the real one:

| Goal, most agents, delay | Ended −7 to +3 points from the goal | Middle result | Limit ran out |
|---|---|---|---|
| 50%, 5 agents, 5 min | 95% of windows | 51% | 0 of 600 |
| 92%, 7 agents, 5 min | 85% | 93% | 0 of 600 |
| 92%, 5 agents, 5 min (default settings) | 32% | 80% | 0 of 600 |
| 92%, 7 agents, 10 min | 44% | 95% | 1 of 600 |

- With the default settings, five agents were often too few to reach the goal. The ceiling comes first; raise it if you want more.
- The queue can hold only what goes through it. With nine agents always at work past the queue, the limit ran out in 299 of 301 windows. In 298 of those, Claude was asked to save the work at least 25 minutes before.
- Real work differs from made-up work. More on the method: [tests](docs/tests.md).

## What it cannot do

- It does not know the cost of a single agent or conversation, in tokens or money. It learns an average price of an hour of work.
- Agents of a session without the plugin are not seen. The session itself is counted as `unseen`.
- Sessions of another settings folder and work on other computers are not counted.
- The percent comes from Claude Code and may lag. Running agents can take a window above the goal.
- A session that gives no sign of life for 72 minutes is taken for closed: agents of it that still run drop out of the count, and as many new ones may start. When Claude Code cannot list the open sessions, this happens after 12 minutes.

## Turn it off, remove it

- Hold nobody: `/rubaduck log`. Switch the plugin off: `claude plugin disable rubaduck@rubaduck`.
- Remove it: close the other sessions, because an open one would write again, type `/rubaduck forget` in the last one, then

```
claude plugin uninstall rubaduck@rubaduck
claude plugin marketplace remove rubaduck
```

A copy of the code stays in the plugin cache of Claude Code.

## Your data

Everything stays on your computer, in the settings folder of Claude Code. The plugin makes no network requests of its own. It stores numbers and random session marks: no prompts, task texts, paths, names or accounts. What it reads and keeps is listed in [privacy](docs/privacy.md).

## Tell us

Please open an issue: what you expected, what happened, your Claude Code version and system. To share your numbers, run `/rubaduck share` and use the "Share your log" form. Leave out prompts, paths and names.

[Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
