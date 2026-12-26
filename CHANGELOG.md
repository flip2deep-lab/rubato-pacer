# Changelog

## 0.2.0 (2026-12-25), a test version

- `/rubato report`: windows by mode, what the queue did, forecast error, agent-hours by model. The history moves there from `/rubato`.
- Each window keeps what it was worked with: model codes and hours, versions, system, plan counts, minutes commands crawled.
- What Rubato counted is marked with `≈`; a percent older than 5 minutes says its age.
- In `log`, once the prices are known, `/rubato` says that `manual` will start advising.
- A plan without a five-hour limit is told so and holds nobody (a spent week still holds).
- A window that ends as the next one is told of is not closed early.
- Includes the fix of 0.1.3.
- Bash and PowerShell commands are timed again: the event used before never reaches a person's plugin, so nothing about commands was recorded.
- `waiting for tests` / `long commands`: said only when every conversation and agent at work waits for one, and no agent is advised then; a window’s record keeps those minutes.
- A shorter status line: `39% → 45% at reset · 7 agents`.
- The last forecast and advice are in the store file under `say`, for a script to read; it goes stale after 15 minutes.
- With less than a week of history, a heavy start of the week lowers the goal.
- A new chart on the front page, drawn from six windows 0.1 recorded (since redrawn with ten windows).
- Checked by tests on Linux only; not yet tried live, and not tried on Windows or macOS. That the pacing is of use is not proven.

## 0.1.3 (2026-12-24)

- An answer from before the reset, arriving late, does not close the new window.

## 0.1.2 (2026-12-24)

- `/rubato plan <file>`: a session that stands with room is reminded of the plan you agreed to.
- After a reset the next stop is told once.

## 0.1.1 (2026-12-24)

- Room for an agent is not always advice to start one: near the reset, while agents wait, while commands crawl; a possibly stuck agent is pointed out.
- The ceiling counts a parent waiting for its agent.

## 0.1.0 (2026-12-23)

- Journal of five-hour windows and weekly percent, chart of what was left.
- Prices of work, agents that fit, forecast, weekly goal.
- Modes `log` (first), `manual`, `auto` with a queue; ceiling and weekly stop.
- English, Russian and Chinese.
