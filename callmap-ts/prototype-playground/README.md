# Prototype: the playground

This is throwaway code for [issue 94](https://github.com/callmap-dev/callmap/issues/94). It has no tests, and it does not follow `CODING_STANDARDS.md`. Do not merge it into `master`. The real build starts from `master`.

It answers one question: does a reader understand a repo better when they can run it and see each value?

## Run it

Install the dependencies at the root of this checkout one time with `npm install`. Then run:

```sh
node callmap-ts/prototype-playground/server.ts <repo> [--base <commit>] [--scope <glob>]... [--port <number>] [--record "<command>"]
```

Open the address that it prints. `--record` runs a command of the repo, such as its tests, and keeps the real inputs of each function.

- `/scenarios` plays the tests, the entry points and the saved scenarios step by step.
- `/` shows the reader page with a run panel.
- `/notebook` lists each function with its inputs.

**WARNING: this prototype runs the code of the repo.** With `bwrap` on Linux, a run has a read-only disk and no network. Without `bwrap` or `unshare`, it prints a warning, and the code can reach the network. The run panel can also turn the protection off for one run. The command of `--record` always runs with no protection.

## Limits

- It plays Jest tests only, and it reads the Jest config only from the `jest` key of `package.json`.
- 2 playgrounds share one cookie, so the second one locks the first. Open the printed address again.
- A nested function runs only inside the function that holds it.
- It ran on Linux only.
