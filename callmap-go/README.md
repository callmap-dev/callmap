# callmap-go

Callmap is a call graph reader for an engineer who still reads code. `callmap-go` is its distribution for Go. It reads only the Go files of a repo, so it needs no Node.

## Install

It needs `go` 1.26 or later.

```sh
go install github.com/callmap-dev/callmap/callmap-go@latest
```

This installs the `callmap-go` command. A review needs no network after that. The reader page names the Go version that built `callmap-go` as its checker.

## Platforms

`callmap-go` supports Linux only. The CI runs its tests and its conformance suite on Linux. macOS and Windows are not tested.

## Run times

A review of `go-gitea/gitea` at `85211296` against `ff68b39c` takes 52.7 s the first time and 2.7 s with the cache. `callmap-go` 0.1.0 measured these times with Go 1.27.4, on Linux 7.3.6 x64 with an Intel Core Ultra 9 185H of 22 cores. They are measured times, not a promise. The [field record](https://github.com/callmap-dev/callmap/blob/master/docs/research/2026-11-30-field-run-of-callmap-go/field-record.md) gives the times of the other 4 repos.

## Review a branch

Run this command in a git repo:

```sh
callmap-go review
```

The command compares the branch with its base, writes the reader page and opens it. It prints the path of the page.

If the scope also has files in another language, the command prints a line that names the distribution for them. For TypeScript and JavaScript, that is `callmap-ts`.

## Flags

```
callmap-go review [<repo>] [--base <commit>] [--scope <glob>]... [--out <file>] [--no-open] [--print-input] [--no-cache] [--editor vscode|jetbrains] [--tests]
```

The [command contract](https://github.com/callmap-dev/callmap/blob/master/docs/command-contract.md) gives the rule for each flag.

## The module

The module `github.com/callmap-dev/callmap/callmap-go` lives in the `callmap-go/` folder of this repo, as ADR-0040 records. The main package is the root of the module. The Go extractor is the package `internal/extractor`, and it runs in the same process as the command. The folder `vendor/` holds `golang.org/x/tools`, so a build from a checkout needs no network.

`go install` builds only from the module's own files, so the module commits a copy of each core file that it embeds:

- `internal/scope/test-globs.json` copies `packages/scope/test-globs.json`.
- `internal/scope/languages.json` copies `packages/scope/languages.json`.
- `page-template.html` copies the page template that `npm run build` writes to `packages/reader-page/dist/page-template.html`.

The CI fails when a JSON copy differs from its source. The page template copy changes only in a pull request that prepares a release.

`cmd/callmap-extract-go` runs the Go extractor as a separate process. Only the extractor tests in `test/` use it. The `callmap-go` command does not.

## Release

1. In a pull request, set the copy of the page template to the build of the same commit: `npm run build && cp packages/reader-page/dist/page-template.html callmap-go/page-template.html`.
2. After the merge, push a tag `callmap-go/v<version>`, for example `callmap-go/v0.1.0`.

The release job builds the page template from the tagged commit, and fails when the copy differs. It then installs `callmap-go` from the checkout, runs the conformance suite for Go, makes the GitHub release and asks the Go module proxy for the version.

## License

MIT.
