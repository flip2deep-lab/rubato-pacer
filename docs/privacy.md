# Privacy

[Back to the README](../README.md)

The plugin makes no network requests of its own. What it stores stays in the settings folder of Claude Code on your computer.

## What it reads

- The five-hour and weekly percent and their reset times.
- The list of agents of the session (status, model, parent) and how many other sessions are open.
- New background agents: the call with its task text, to queue it in `auto` and to start it later unchanged.
- Your messages, only to see whether one is a reminder that Rubaduck itself sent.
- Bash and PowerShell calls: the command, when it started and ended. The command and its result are not changed.
- Notices of finished background tasks: their task number and outcome.
- The plan file you name with `/rubaduck plan`, to count its tasks.
- Its own `plugin.json`, the versions of Claude Code and the system, and your home folder if a path you type starts with `~`.

## What it stores on disk

- Per five-hour window: numbers (percents, hours, counts, forecasts), model family and version codes, versions, system.
- Prices of work, your mode, the room setting and random session marks.
- Of a command, a short hash of its kind (program with subcommand or script name) and how long it took. The hash is not salted: somebody who has the file can guess common commands.
- Only while Claude Code fails to keep the queue: the time and a short hash of each queued task that has left it, so that none starts twice. They are erased when it works again.

Windows are kept in detail for 8 weeks, then as weekly sums. The record is meant to stay small (under 80 KB). A value Rubaduck cannot read is set aside, not deleted.

## What it does not store

No prompts, task texts, paths, names or accounts.

In the memory of the session, not in the store: the queued agent calls (with their prompts), and the path of your plan file. The names of queued tasks that never started are written into your conversation, so that Claude can be told.

## What it runs

- One short shell command at session start, which prints the line about an old Claude Code version.
- In `auto`, the queued `Agent` calls, unchanged.

It writes one other file only when you ask: `/rubaduck share <file>`. It never overwrites a file.

## Sharing

`/rubaduck share` shows a table of numbers, with no dates. It is shown to you. If you type it while Claude is working, Claude Code may pass the text on to the model. Rubaduck sends nothing.

## Erasing

`/rubaduck forget` erases what Rubaduck has stored, except the marks that count open sessions. Close the other sessions first, or they will write again.
