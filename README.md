# Rubato

Experimental, 0.2.0. A plugin for Claude Code that paces background agents, so that the five-hour usage limit is neither exhausted early nor left unused.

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

## Without a five-hour limit

Where Claude Code reports a weekly limit and no five-hour one, `/rubato` says in one line that Rubato is not used on this plan, and advises nothing. Before any reading it says only that there is none yet.

## Install

Two commands, the catalog and then the plugin:

```
claude plugin marketplace add <folder or repository>
claude plugin install rubato@rubato
```

To remove it: close the other sessions (an open one would write again), `/rubato forget` in the last one, then `claude plugin uninstall rubato@rubato` and `claude plugin marketplace remove rubato`. A copy of the code stays in the plugin cache of Claude Code.

## What it reads and stores

- **Bash commands are observed after they end.** Rubato does not change or delay the call itself, but it reads the command and how long it took, to learn how the computer keeps up.
- The notices of finished background tasks are read for their number and outcome, passed on unchanged and not stored.
- Of a command only a short hash of its kind and its usual duration are stored. The hash is not salted: somebody who has the file can guess common commands, such as `npm test`, from a word list.
- The plan file you name with `/rubato plan` is read to count its tasks. Its absolute path, a number standing for the list of tasks and the time of the last reminder are kept in the session's memory only, not in the file below; in `auto` the reminder to Claude names the path.
- With each window are kept, as numbers: the model codes (family and version, never another name) with their hours, the versions of Rubato and Claude Code, the system, whether the named plan had open tasks and how many were closed, and the minutes commands crawled. While a window is open it also holds, for a named plan, the number standing for its list and the open counts.
- Everything else stored is numbers and random session marks. No prompts, paths, names or accounts. Nothing is sent anywhere.
- One file in the settings folder of Claude Code, meant to stay under 64 KB (under 62 KB in the tests, eight weeks round the clock with four models). A value Rubato cannot read is set aside there, not deleted.

## Known limits

- The percentage Claude Code reports may lag behind the work. Rubato does not correct for it.
- Agents already running are never stopped, so a window can end above the goal.
- Never held, so they can go over the ceiling: agents in the foreground, forks, remote agents, agents with a name, agents of workflows, of other agents and of other plugins, any run with `claude -p`, and what you let go with `run` or `pause`.
- Tried with Claude Code 2.1.355, mostly on a test bench: live use is not proven yet.
