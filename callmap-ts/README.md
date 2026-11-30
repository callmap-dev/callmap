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

`callmap-ts` supports Linux and macOS. The CI runs its tests and its conformance suite on both. Windows is not tested.

## Flags

```
callmap-ts review [<repo>] [--base <commit>] [--scope <glob>]... [--tsconfig <file>] [--out <file>] [--no-open] [--no-cache] [--editor vscode|jetbrains] [--tests]
```

The [command contract](https://github.com/callmap-dev/callmap/blob/master/docs/command-contract.md) gives the rule for each flag.

## License

MIT. The package bundles third-party packages. `dist/THIRD-PARTY-NOTICES.txt` gives the license of each one.
