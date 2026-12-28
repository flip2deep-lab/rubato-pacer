# Troubleshooting

[Back to the README](../README.md)

## "Rubaduck is off: it needs Claude Code 2.1.333 or newer"

Update Claude Code and start a new session.

## No numbers

| `/rubaduck` says | Meaning |
|---|---|
| No usage reading for the current five-hour window yet. | Claude Code has reported nothing yet. Send a message and wait for the answer. |
| Learning what work costs here | Ten points of a window have to be spent under watch first. |
| The last reading is over 15 minutes old | Advice comes back with the next reading. |
| No five-hour limit is reported | Rubaduck does not pace on this plan. |

## A queued agent does not start

`/rubaduck` names the reason. To start it now: `/rubaduck run 1`. To let everything go: `/rubaduck pause` or `/rubaduck log`. A used up five-hour limit holds the queue till its reset against all but `run`.

If the queue stands still though there is room, Claude Code may have stopped answering. Restart it: the queue of that session is then lost, and Claude is told the names of its tasks when you take the conversation up again.

## `unseen` in the line

A session has no fresh mark: it has no plugin, or it has stopped answering. A silent one keeps the places of its agents, and the advice then says so, for example `unseen 1 holds 5 places`. A closed session leaves the count; a killed one may take some minutes.

## Back to log

`auto` turns itself back to `log` and says why:

| The line says | Meaning |
|---|---|
| the limit was used up in a window where Rubaduck started agents | 100% was reached |
| the forecast of one hour was off by over 10 points in 2 windows of 3 | the forecast is not good enough here |
| more than 3 turns of its own in one window | too many own turns |
| the queue stood for over 10 minutes with room for it | agents waited for nothing |
| a queued task was lost | for example, its session closed |
| queued tasks did not start, 4 times in one window | starting agents keeps failing |

It is offered again after 3 good windows. Please report it with the form in Issues.

## No ducks

A terminal shows text only. In the desktop app the ducks stand on the prompt only when there is room over it. After `/rubaduck room off` they are in the bottom line. VS Code draws them only when there are agents and the window is wide enough.

## The percent differs from `/usage`

Rubaduck shows the last reading it got, and says its age when it is over 5 minutes old. `≈` marks its own estimate.
