# callmap-ts

Callmap is a call graph reader for an engineer who still reads code. `callmap-ts` is its distribution for TypeScript and JavaScript. It reads only the TypeScript and JavaScript files of a repo, so it needs no Go.

## Review a branch

Run this command in a git repo. It needs Node 22.18 or later.

```sh
npx callmap-ts review
```

The command compares the branch with its base, writes the reader page and opens it. It prints the path of the page.

If the scope also has files in another language, the command prints a line that names the distribution for them. For Go, that is `callmap-go`.

## Platforms

`callmap-ts` supports Linux only. The CI runs its tests and its conformance suite on Linux. macOS and Windows are not tested.

## Run times

A review of `apache/echarts` at `34f4d927` against `b014e953` takes 23.2 s the first time and 16.5 s with the cache. `callmap-ts` 0.1.0 measured these times on Node 22.23.1, on Linux 7.3.6 x64 with an Intel Core Ultra 9 185H of 22 cores. They are measured times, not a promise. The [field record](https://github.com/callmap-dev/callmap/blob/master/docs/research/2026-11-30-field-run-of-callmap-ts/field-record.md) gives the times of the other 4 repos.

## Flags

```
callmap-ts review [<repo>] [--base <commit>] [--scope <glob>]... [--tsconfig <file>] [--out <file>] [--no-open] [--print-input] [--no-cache] [--editor vscode|jetbrains] [--tests]
```

The [command contract](https://github.com/callmap-dev/callmap/blob/master/docs/command-contract.md) gives the rule for each flag.

## License

MIT. The package bundles third-party packages. `dist/THIRD-PARTY-NOTICES.txt` gives the license of each one.
