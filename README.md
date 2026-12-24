# Rubato

> **Test version, 0.1.3.** Rubato is early and experimental, and it is not yet proven that it helps. After installation it only records. Try it in `log` first, and use `auto` only if you accept that it may start turns of its own.

A plugin for Claude Code that paces background agents, so that the five-hour usage limit is neither exhausted early nor left unused.

## Why

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/windows-dark.svg">
  <img alt="Five finished windows in a row: 85, 84, 63, 40 and 84 percent of the limit used" src="docs/windows-light.svg" width="760">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pace-dark.svg">
  <img alt="Percent of the limit used during one window against an even pace: 30 percent an hour, then 4" src="docs/pace-light.svg" width="760">
</picture>

These are real readings of one person's account. They show the problem, not a benefit of Rubato: it held back no agent in these windows. A comparison with and without it comes later, see the [roadmap](ROADMAP.md).

## Modes

After installation Rubato only records. It advises or holds agents only after you choose so.

| Command | What it does |
|---|---|
| `/rubato` | what is used, how many agents run, what waits |
| `/rubato log` | records only (the first mode) |
| `/rubato manual` | advises, holds nobody |
| `/rubato auto` | queues new background agents that do not fit, starts them when they do |
| `/rubato pause [minutes]`, `run N`, `drop N` | let everything go for a while; start or remove one queued agent |
| `/rubato plan <file>`, `plan off` | name the plan you agreed to, for this session; let it go |
| `/rubato chart` | what was left at each reset |
| `/rubato forget` | erases everything Rubato has stored |

The mode is one for all sessions that share a settings folder. In `auto` the ceiling on agents (5 unless you change it) and the weekly stop (98%) hold for the agents Rubato queues from the first minute; the five-hour limit is taken into account once ten points of a window were spent while Rubato watched. The queue lives in its session: closing the session loses it.

**`auto` can start turns of its own**, which spend the limit: when a queued agent could not be started or waited over an hour. Near 95% it also asks Claude, inside the running turn, to save the work. `/rubato` shows how many turns it started. `log` and `manual` start none.

In `manual` and `auto` room for an agent is not always advice to start one: none is advised within 40 minutes of the reset, while at least two agents, and no fewer than are at work, wait for background work of their own or an approval, or (named in `manual` only) while commands crawl with agents standing in them. An agent listed as running while the percent stands still is pointed out as possibly stuck. For a window that ended short of its goal `/rubato` lists what was seen; whether there was work to give more agents, Rubato cannot tell.

With a plan named, `manual` and `auto` remind you when there is room, no agent of this session works or waits, more than 40 minutes are left to the reset and the plan has open tasks (`- [ ]`): after five minutes of that, at most once in 30 minutes, and not again until the open count or the five-hour window changes. When the list of tasks itself changes (marks do not count), Rubato asks you to name the plan again. It stays silent while the session waits for your answer. After a five-hour reset, before any new reading, it reminds once and says so. In `manual` nothing goes to Claude. In `auto`, if a turn is running, Claude gets the reminder inside it; sent in the last step of a turn, it may begin the next one, which `/rubato` counts among the turns Rubato started.

## Install

Two commands, the catalog and then the plugin:

```
claude plugin marketplace add <address of this repository>
claude plugin install rubato@rubato
```

To remove it: close the other sessions (an open one would write again), `/rubato forget` in the last one, then `claude plugin uninstall rubato@rubato` and `claude plugin marketplace remove rubato`. A copy of the code stays in the plugin cache of Claude Code.

## What it reads and stores

- **Bash commands are observed after they end.** Rubato does not change or delay the call itself, but it reads the command and how long it took, to learn how the computer keeps up.
- The notices of finished background tasks are read for their number and outcome, passed on unchanged and not stored.
- Of a command only a short hash of its kind and its usual duration are stored. The hash is not salted: somebody who has the file can guess common commands, such as `npm test`, from a word list.
- The plan file you name with `/rubato plan` is read to count its tasks. Its absolute path, a number standing for the list of tasks and the time of the last reminder are kept in the session's memory only, not in the file below; in `auto` the reminder to Claude names the path.
- Everything else stored is numbers and random session marks. No prompts, paths, names or accounts. Nothing is sent anywhere.
- One file in the settings folder of Claude Code, meant to stay under 64 KB (under 46 KB in the tests). A value Rubato cannot read is set aside there, not deleted.

## Known limits

- The percentage Claude Code reports may lag behind the work. Rubato does not correct for it.
- Agents already running are never stopped, so a window can end above the goal.
- Never held, so they can go over the ceiling: agents in the foreground, forks, remote agents, agents with a name, agents of workflows, of other agents and of other plugins, any run with `claude -p`, and what you let go with `run` or `pause`.
- Tried with Claude Code 2.1.355 in the desktop app on Linux: `log` and `manual` for about a day, `auto` on a test bench only. An older version, 2.1.330, installed the plugin but did not run `/rubato`. Windows and macOS are not tested.

## Tell us

Tests are what this version is for. Please open an issue with what you expected, what happened, the version of Claude Code and your system. Leave out prompts, paths and names.

[Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
