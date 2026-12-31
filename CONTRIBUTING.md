# Contributing

## Tests

From the folder of the plugin:

```
claude plugin test .
claude plugin validate . --strict
```

The tests run inside Claude Code's plugin kit; nothing is installed. New behaviour starts with a test that fails. The stress tests run their full set when the folder is named `stress-full`.

## Rules

- **No model turns in `log` and `manual`.**
- **No network.**
- **No new reads.** What is read and stored is listed in [privacy](docs/privacy.md); a change that needs more is discussed first.
- Rubaduck stops no agent itself. In doubt, or on an error, a call goes through; a limit known to be reached still holds.
- A new number (a threshold, a limit) says where it comes from, or that the project chose it.
- What a person reads is in `hooks/words.ts`, in all three languages; what Claude reads is in `hooks/queue.ts` and `hooks/steps.ts`, in English.

## Map of the code

All in `hooks/`; the tests sit beside it.

| File | What it does |
|---|---|
| `register.tsx` | what the plugin listens to |
| `command.ts` | `/rubaduck` and its words |
| `look.ts` | one look at the clock, limits and agents, and when to look |
| `auto.ts`, `queue.ts` | the queue and what Claude is told about it |
| `steps.ts` | the messages before the limit, after the reset and about the week |
| `trust.ts` | the offer of `auto` and the way back to `log` |
| `state.ts`, `store.ts` | what the parts share; the store |
| `pace.ts`, `judge.ts`, `why.ts` | prices, agents that fit, reasons |
| `journal.ts`, `aux.ts`, `about.ts`, `shape.ts` | the record of windows and its shapes |
| `load.ts`, `plan.ts` | commands being waited for; the plan file |
| `text.ts`, `words.ts`, `report.ts`, `share.ts` | what a person reads |
| `screen.tsx`, `chart.ts`, `room.tsx`, `perch.tsx`, `ducks.ts` | the status line, the chart, the ducks |
| `stress.ts` | the generator of the stress tests |
| `stress-common.ts` | what the files of the stress tests, `stress-*.test.ts`, share |
| `hooks.json` | loads the module; the line for an old Claude Code |
