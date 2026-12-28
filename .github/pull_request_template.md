**What changes, and why**

**How it was checked**

- [ ] `claude plugin test .` passes; new behaviour has a test that failed before
- [ ] `claude plugin validate . --strict` passes
- [ ] No network, no new reads, no model turns in `log` and `manual`
- [ ] A new number says where it comes from, or that the project chose it
- [ ] The README and the changelog still match what the plugin does
- [ ] No prompts, paths, names or access keys in the change

The rules are in [CONTRIBUTING.md](../blob/main/CONTRIBUTING.md).
