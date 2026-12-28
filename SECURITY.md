# Security

## Supported versions

Rubaduck is a test version. Only the latest release gets fixes.

## Reporting a problem

Please do not put the details of a security problem in a public issue.

1. If the **Security and quality** tab of this repository offers **Report a vulnerability**, use it: only the maintainers see the report.
2. If it does not, open an issue that says only that you found a security problem and want to report it privately. Leave out what it is and how to use it.

Useful in the private report: the version of Rubaduck and of Claude Code, your system, what happens and how to repeat it. Leave out prompts, paths, names and access keys.

There is no promised time for an answer, and no reward.

## What counts

Rubaduck says that it makes no network requests of its own, keeps no prompts, task texts, paths, names or accounts in its store file, does not change the commands it times, holds only new background agents of the conversation and starts them unchanged, and starts model turns only in `auto`. Anything that breaks one of these is worth a report. What it reads, stores and runs is listed in [privacy](docs/privacy.md), together with a known weakness: the hashes of command kinds are not salted, so common commands can be guessed by somebody who has the file.
