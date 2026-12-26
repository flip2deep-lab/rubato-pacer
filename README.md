# Rubato

> **Test version, 0.2.0.** Rubato is early and experimental, and it is not yet proven that it helps. After installation it only records. Try it in `log` first, and use `auto` only if you accept that it may start turns of its own.

A plugin for Claude Code that paces background agents, so that the five-hour usage limit is neither exhausted early nor left unused.
It learns what an hour of work costs you, tells how many agents fit until the reset and, if you ask it to, queues the rest.
After installation it only records. It advises or holds agents only after you choose so.

## New in 0.2

- **It sees when tests hold the work.** While everything at work waits for tests or other long commands, Rubato says that more agents won’t help and advises none.
- **It counts the weekly limit from the first day.** A heavy start of the week lowers the goal, even before Rubato has seen a whole week.
- **A short status line:** `39% → 45% at reset · 7 agents`.
- **A script can read the advice** from the store file, at no cost to the model.

Also a `/rubato report`, a `≈` on every number Rubato counted itself, and plans without a five-hour limit are told so. Live use of it is still short, see [how far it is proven](#how-far-it-is-proven). The full list is in the [changelog](CHANGELOG.md).

## Why

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/windows-dark.svg">
  <img alt="Ten five-hour windows in a row, percent of the limit used at the reset: 40, 84, 60, 52, 50, 62, 68 against a goal of 92, then 76, 55, 52 against goals lowered by the weekly limit to 43, 31 and 23; none ran out" src="docs/windows-light.svg" width="760">
</picture>

These are real windows of one person’s account, as Rubato recorded them: 1–6 with 0.1, 7 partly with 0.1.3 and partly with 0.2.0 (the update came inside it), 8–10 with 0.2.0. Windows 1 and 2 were in `log`, 3 changed mode inside, 4–10 were in `manual`. No agent was queued in any of them.

- **Windows 1–7 show the problem Rubato is for:** limit left unused. Why it stayed unused is mostly not recorded. They do not show a benefit of Rubato.
- **Windows 8–10 show no benefit either.** The weekly limit had lowered their goal to 43%, 31% and 23%. `manual` only advises. The person knowingly chose to go by the five-hour limit alone for the time being instead of running fewer agents for the week’s sake, and these windows ended 24 to 33 points above the goal.

The modes and versions here are not a comparison. A comparison with and without Rubato comes later, see the [roadmap](ROADMAP.md).

## What `/rubato` shows

Real output of the plugin in `auto`, taken from its test bench (the numbers are made up):

```
Rubato: auto
Five-hour window: 40% used, resets in 3 h 00 min
Week: 30% used
At this pace: ≈88% ± 12 at the reset (goal 92%)
Agents running: 1 here, 1 in all sessions seen (1)
Agents that fit now: ≈1
Waiting: 3
  1. review the parser (for 0 min)
  2. write tests for the loader (for 0 min)
  3. update the docs (for 0 min)
Last window: 84% used at the reset. History: /rubato report
Turns Rubato itself started in this window: 0
```

`≈` marks what Rubato counted itself. A percent without it is the one Claude Code reported; a five-hour percent older than 5 minutes says its age.

## Install

Two commands, the catalog and then the plugin. Claude Code 2.1.333 or later is needed (for the `session.state` event).

```
claude plugin marketplace add <address of this repository>
claude plugin install rubato@rubato
```

To remove it: close the other sessions (an open one would write again), `/rubato forget` in the last one, then `claude plugin uninstall rubato@rubato` and `claude plugin marketplace remove rubato`. A copy of the code stays in the plugin cache of Claude Code.

## Three modes

| Mode | What Rubato does | Model turns it starts |
|---|---|---|
| `/rubato log` | records only (the first mode). Once it knows what work costs, `/rubato` says that `manual` will start advising | none |
| `/rubato manual` | advises, holds nobody | none |
| `/rubato auto` | queues new background agents that do not fit, starts them when they do | a few, see below |

Other commands:

| Command | What it does |
|---|---|
| `/rubato` | what is used, how many agents run, what waits |
| `/rubato report` | the record so far: windows by mode, what was left, how far the forecast was off, what the queue did, agent-hours by model |
| `/rubato pause [minutes]`, `run N`, `drop N` | let everything go for a while; start or remove one queued agent |
| `/rubato plan <file>`, `plan off` | name the plan you agreed to, for this session; let it go |
| `/rubato chart` | what was left at each reset |
| `/rubato forget` | erases everything Rubato has stored |

The mode is one for all sessions that share a settings folder. In `auto` the ceiling on agents (5 unless you change it) and the weekly stop (98%) hold for the agents Rubato queues from the first minute; the five-hour limit is taken into account once ten points of a window were spent while Rubato watched. The queue lives in its session: closing the session loses it.

**`auto` can start turns of its own**, which spend the limit: when a queued agent could not be started or waited over an hour. Near 95% it also asks Claude, inside the running turn, to save the work. `/rubato` shows how many turns it started. `log` and `manual` start none.

The status line reads like `39% → 45% at reset · 7 agents`: used now, the forecast and the agents at work in all sessions, always in English. The spread and the reasons are in `/rubato`.

**The ceiling counts for advice too.** In `manual` Rubato never advises more agents than the ceiling (5 at first). With six at work it says to start no new ones even when the forecast is well below the goal, and 0.2.0 does not say that the ceiling is the reason. If you want more at once, raise it in `settings.json`: `"pluginConfigs": { "rubato@rubato": { "options": { "agents": 7 } } }`.

**Waiting for tests or other long commands.** Rubato says `waiting for tests; more agents won’t help` (or `long commands`), and advises no agent, only when 100 % of those at work (every conversation and agent, in every session) wait for a command: while even one of them does anything else, the advice about agents stays as it was. One waits when its Bash or PowerShell command has run for 3 minutes, or commands of a minute and longer took half of the last half hour; time at a permission question does not count. "Tests" are commands whose program, script or subcommand says so (`npm test`, `pytest`, `run-tests.sh`). A background command of the conversation counts while it runs only if the conversation has no turn going and it is such a test or its kind has ended before; an agent's counts for as long as the agent stands waiting after it (its end is not told to Rubato), from the first minute. Servers and watchers (`npm run dev`, `docker compose up`, `--watch`, `tail -f`) never count. These thresholds are chosen by the project, not measured.

In `manual` and `auto` room for an agent is not always advice to start one: none is advised within 40 minutes of the reset, while at least two agents, and no fewer than are at work, wait for background work of their own or an approval, or (named in `manual` only) while commands crawl and take most of the time. An agent listed as running while the percent stands still is pointed out as possibly stuck. For a window that ended short of its goal `/rubato report` lists what was seen; whether there was work to give more agents, Rubato cannot tell.

With a plan named, `manual` and `auto` remind you when there is room, no agent of this session works or waits, more than 40 minutes are left to the reset and the plan has open tasks (`- [ ]`): after five minutes of that, at most once in 30 minutes, and not again until the open count or the five-hour window changes. When the list of tasks itself changes (marks do not count), Rubato asks you to name the plan again. It stays silent while the session waits for your answer. After a five-hour reset, before any new reading, it reminds once and says so. In `manual` nothing goes to Claude. In `auto`, if a turn is running, Claude gets the reminder inside it; sent in the last step of a turn, it may begin the next one, which `/rubato` counts among the turns Rubato started.

`/rubato report` averages only windows that say something: not closed early, somebody at work in the last hour, the last number fresh, watched at least 240 minutes. A mode with fewer than three such windows gets no averages. A difference between modes does not show that the mode made it.

## What it sees and what it does not

| Sees | Does not see |
|---|---|
| the five-hour and weekly percent and their reset times, as Claude Code reports them | what a single agent or conversation costs, tokens, money |
| agents of this session and their status; agents of workflows | agents of sessions that do not run Rubato, and work on other computers |
| how many conversations and agents work in other sessions that share the settings folder | whether they wait for you, or for each other |
| how long Bash commands took, and which run now (not the background commands of agents) | whether there is more permitted work to hand out |
| open tasks of the plan you named | which account a session belongs to |

## Without a five-hour limit

Where Claude Code reports a weekly limit and never a five-hour one, `/rubato` says in one line that Rubato is not used on this plan, advises nothing and holds nobody. One exception: once the week is spent (98%), `auto` holds new agents as on any plan, because between two five-hour windows the two look the same. Before any reading it says only that there is none yet.

## What it reads and stores

- **Bash and PowerShell calls are timed.** Rubato does not change the call or its result; it reads the command, when it started and when it ended, to learn how the computer keeps up and whether the session waits.
- **For a script of yours**, `manual` and `auto` keep the key `say` in the store file (`plugins/store/rubato_*.json` in the settings folder), at no cost to the model: `t` (minutes since 1970, when written), `till` (stale after this minute, `t` + 15), `week` (the weekly reset: tells accounts apart), `mode`, `reset` (minutes), `used` and `end` (percent, `end` is the forecast), `agents`, `can` (agents that fit), `advice` (`more`, `fewer`, `fine`, `unknown`, `tests`, `long`, `late`, `slow`, `stands`, `hung`) and `line` (the status line). Unknown values are `null`; switching to `log` removes the key. This prints the line, and nothing once it is stale:

  ```
  python3 -c 'import json,glob,os,time;[print(s["line"]) for f in glob.glob(os.path.expanduser(os.environ.get("CLAUDE_CONFIG_DIR") or "~/.claude")+"/plugins/store/rubato_*.json") for s in [json.load(open(f)).get("say")] if s and s.get("till",0)>time.time()/60]'
  ```
- The notices of finished background tasks are read for their number and outcome, passed on unchanged and not stored.
- Of a command only a short hash of its kind (program with subcommand or script name) and its usual duration are stored. The hash is not salted: somebody who has the file can guess common commands, such as `npm test`, from a word list.
- The plan file you name with `/rubato plan` is read to count its tasks. Its absolute path, a number standing for the list of tasks and the time of the last reminder are kept in the session's memory only, not in the file below; in `auto` the reminder to Claude names the path.
- With each window are kept, as numbers: the model codes (family and version, never another name) with their hours, the versions of Rubato and Claude Code, the system, whether the named plan had open tasks and how many were closed, and the minutes commands crawled. While a window is open it also holds, for a named plan, the number standing for its list and the open counts.
- Everything else stored is numbers and random session marks. No prompts, paths, names or accounts. Nothing is sent anywhere.
- One file in the settings folder of Claude Code, meant to stay under 80 KB (in the tests: under 64 KB of windows and weeks after two years round the clock with four models, plus up to 14 KB of command timings). A value Rubato cannot read is set aside there, not deleted.

## Known limits

- The percentage Claude Code reports may lag behind the work. Rubato does not correct for it.
- Agents already running are never stopped, so a window can end above the goal.
- Never held, so they can go over the ceiling: agents in the foreground, forks, remote agents, agents with a name, agents of workflows, of other agents and of other plugins, any run with `claude -p`, and what you let go with `run` or `pause`.
- Two accounts on one computer share the record. Windows are told apart by their weekly reset; where neither account has one, they cannot be.

## How far it is proven

| | |
|---|---|
| Tried live, with a small probe plugin before Rubato was written | the limits reach a plugin; a refused `Agent` call is not repeated by Claude; the queued call starts later and its report comes back to the same conversation; the end of a background command is seen |
| Tried live with Rubato 0.1 | recording in `log` and advice in `manual`, a little over a day, desktop app on Linux. Claude Code 2.1.330 installed the plugin but did not run `/rubato` |
| Seen live with Rubato 0.2.0, in `manual` (desktop app, Linux) | the update from 0.1.3 kept the mode and the record; the short status line, the forecast and the advice for a script were written with six agents at work; three whole windows were recorded after the one the update came in |
| Prices checked on those three windows | Rubato’s prices an hour before the reset, applied to the hours then worked, missed the percent at the reset by 3.4, 3.6 and 0.7 points. The forecast on screen has to guess those hours too, so this does not show how far it is off |
| Tests only (Claude Code 2.1.355, on a test bench, Linux) | the rest of what is new in 0.2.0, `auto`, the queue, plans without a five-hour limit |
| Not verified | whether the forecasts it shows hold; 0.2.0 over whole windows in `log` or `auto`; `auto` in live use; that the pacing or its advice is of use; Windows and macOS; the chart panel on screen; what a plan without a five-hour limit really reports |

## Tell us

Tests are what this version is for. Please open an issue with what you expected, what happened, the version of Claude Code and your system. Leave out prompts, paths and names.

[Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
