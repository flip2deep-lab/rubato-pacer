# Contributing

## Tests

From the folder of the plugin:

```
claude plugin test .
claude plugin validate . --strict
```

The tests run inside Claude Code's plugin kit; nothing is installed. New behaviour starts with a test that fails.

## Rules

- **No tokens in `log` and `manual`:** no model turns, nothing added to the conversation or its context.
- **No network.**
- **No new reads.** What is read and stored is listed in the README; a change that needs more is discussed first.
- Running agents are never stopped. In doubt, or on an error, a call goes through.
- A new number (a threshold, a limit) says where it comes from, or that the project chose it.
- What a person reads is in `hooks/words.ts`, in all three languages; what Claude reads is in `hooks/queue.ts`, in English.
- The code in `hooks/`, without tests and without `words.ts`, stays under 100,000 bytes.
