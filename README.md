# Rubato

Experimental, 0.1.0. A plugin for Claude Code that paces background agents, so that the five-hour usage limit is neither exhausted early nor left unused.

## Modes

After installation Rubato only records. It advises or holds agents only after you choose so.

| Command | What it does |
|---|---|
| `/rubato` | what is used, how many agents run, what waits |
| `/rubato log` | records only (the first mode) |
| `/rubato manual` | advises, holds nobody |
| `/rubato auto` | queues new background agents that do not fit, starts them when they do |
| `/rubato pause [minutes]`, `run N`, `drop N` | let everything go for a while; start or remove one queued agent |
| `/rubato chart` | what was left at each reset |
| `/rubato forget` | erases everything Rubato has stored |

The mode is one for all sessions that share a settings folder. In `auto` the ceiling on agents (5 unless you change it) holds from the first minute; the usage limit is taken into account once ten points of a window were spent while Rubato watched. The queue lives in its session: closing the session loses it.

## Install

Two commands, the catalog and then the plugin:

```
claude plugin marketplace add <folder or repository>
claude plugin install rubato@rubato
```

To remove it: `/rubato forget`, then `claude plugin uninstall rubato@rubato` and `claude plugin marketplace remove rubato`. A copy of the code stays in the plugin cache of Claude Code.

## What it reads and stores

- **Bash commands are observed after they end.** Rubato does not change or delay the call itself, but it reads the command and how long it took, to learn how the computer keeps up. This adds under a millisecond, 3 ms at worst.
- Of a command only a short hash of its kind and its usual duration are stored. The hash is not salted: somebody who has the file can guess common commands, such as `npm test`, from a word list.
- Everything else stored is numbers. No prompts, paths, names or accounts. Nothing is sent anywhere.
- One file in the settings folder of Claude Code, 64 KB at most (38 KB in a test with two years of windows).

## Known limits

- The percentage Claude Code reports may lag behind the work. Rubato does not correct for it.
- Agents already running are never stopped, so a window can end above the goal.
- Agents of workflows, agents with a name, and agents started by other agents are counted but never held.
- Tested with Claude Code 2.1.355. The times above are from a test bench, not from live sessions.
