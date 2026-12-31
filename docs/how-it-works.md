# How it works

[Back to the README](../README.md)

## What it counts

- **Used**: the five-hour percent Claude Code reports, plus the estimated work since that reading.
- **Prices**: what an hour of a conversation and an hour of an agent cost, in percent of the limit. They are learned from your own windows. Nothing is learned until ten points of a window were spent under watch.
- **Agents that fit**: how many agents, in all sessions together, can work until the reset and still end at the goal. The ceiling (5 by default) caps it.
- **Forecast**: where the window ends if the same number of agents goes on. It is an estimate. `±` shows how sure it is.

With agents at work, a reading older than 15 minutes gives no advice. At the goal nobody new begins, however old the reading is.

## All sessions

The counts read `here 1 · all 3 · sessions 2`, in the line of a terminal and of VS Code and in the answer to `/rubaduck`: agents alive in this session, agents alive in all sessions, and open sessions. Each session with the plugin leaves a small mark in the store. Rubaduck asks Claude Code for the list of open sessions, without a model turn. A session with no fresh mark is `unseen`: it is there, but its agents are not known. A listed session that is silent keeps the places of the agents it had, for up to 72 minutes; after that it is taken for closed.

Sessions are counted only within one settings folder.

## The queue

In `auto` a new background agent of the conversation that does not fit is queued. Claude is told not to start the task again. Rubaduck later starts the same call, under your usual rules and permissions. It goes first come, first started.

A task waits until the five-hour reset plus one hour, 6 hours at most. With the week at its stop it waits an hour. Then it is taken off the queue and named to Claude.

If Rubaduck cannot read its own data, it does not hold calls, unless the last numbers known say a limit is reached.

## Steps before the limit

Only in `auto`, only while agents work, and only if the forecast says the limit will run out:

1. Claude is asked to save long work and start nothing new.
2. Later, Claude is asked to stop agents that will not finish in time and to write down where they stopped.
3. From 97% nothing is said and no turn is started.

The first two points lie between 75% and 97%, earlier when more agents work. After the reset, if the conversation stays silent for 5 minutes, it is asked once to continue the saved work. It is not asked when the window was cut off at its limit, because Claude Code can continue that itself.

## Turns Rubaduck starts

`log` and `manual` start no model turns. `auto` can: for the messages above, for a reminder of your plan, and to tell Claude that a queued agent did not start. Turns for the steps, the week and the plan are at most 3 a window for all sessions together; the message to stop is outside that. Word about queued tasks can start its own turns, at most 4 a window in a session: the fourth also turns `auto` back to `log`. A message also goes into a turn that is already running. The count of own turns that `/rubaduck` shows leaves out the message to stop and the word about queued tasks.

## The week

Below the weekly stop (98%) the week does not change the goal of a window. At the stop, `auto` starts no new agents, and `manual` advises none. If the week would reach the stop before it resets, at the pace of the last 24 hours, `/rubaduck` says about when. Within 3 points of the stop, `auto` asks Claude once to save the week's work.

## Waiting for tests

Rubaduck says `waiting for tests; more agents won’t help` (or `long commands`) only when everything at work, in every session, waits for a command. A command is waited for after 3 minutes, or when commands of a minute or longer took half of the last half hour. Tests are recognised by name (`npm test`, `pytest`, `make check`, `run-tests.sh`). Servers and watchers never count. These thresholds are chosen by the project, not measured.

## Other advice

- No new agent is advised within 40 minutes of the reset.
- Nor while at least two agents, and no fewer than are at work, wait for background work or an approval.
- An agent listed as running while the percent stands still is pointed out as possibly stuck.
- With `/rubaduck plan <file>`, `manual` and `auto` remind you when there is room, no agent works or waits and the list has open tasks (`- [ ]`). At most once in 30 minutes.

## The offer of auto, and the way back

`auto` is offered after 3 windows in a row whose forecasts, 2 and 1 hours before the reset, were within 10 points. A window in which less than 15% was spent does not count. If you say no, it is not offered for 10 windows.

## The ducks

The age of an agent duck follows its model: a duckling for Haiku, an ordinary duck for Sonnet, a clever one for Opus, a wise old one for Fable. A session duck wears a band on its wing; it sleeps when nothing happens and is a pale outline when unseen. In the desktop app up to 12 stand on the edge of the prompt, as many as fit, and the rest is `+N`. With reduced motion they stand still. VS Code draws them above the prompt with the numbers as text; a terminal shows text only. `/rubaduck room off` takes the ducks away.

The desktop app has no line of Rubaduck's at the bottom: not in the footer and not as a status line. `/rubaduck` gives the numbers there. In a session that a terminal draws too, the status line stays.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="ages-dark.svg">
  <img alt="A session duck with its agents: Haiku, Sonnet, Opus and Fable; then a sleeping session and an unseen one" src="ages-light.svg" width="537">
</picture>

Left to right: a session with a Haiku, a Sonnet, an Opus and a Fable agent; a sleeping session; an unseen one.

## Plans without a five-hour limit

Where Claude Code reports a weekly limit and never a five-hour one, Rubaduck says in one line that it is not used on this plan and holds nobody. A spent week still holds new agents in `auto`.

## For your own script

`manual` and `auto` keep the key `say` in the store file (`plugins/store/rubaduck_*.json` in the settings folder):

`t` (minutes since 1970), `till` (stale after this minute), `week` (weekly reset), `mode`, `reset`, `used`, `end` (forecast), `agents`, `can`, `here`, `all`, `sessions`, `unseen`, `advice`, `why` and `line`, both always in English. Unknown values are `null`. `log` removes the key.
