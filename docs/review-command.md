# The review command

Each distribution has the `review` command: `callmap-ts review` and `callmap-go review`. Both take the same flags, except `--tsconfig`, which only `callmap-ts` takes. The README lists the flags, and `docs/command-contract.md` gives the rule of each flag and each message.

## The distributions

Each distribution reads only the files of its own language. If the scope holds files of another language, the command prints one line that names the distribution for them. A call never crosses from one language to another.

- **`callmap-ts`** reads TypeScript and JavaScript with the TypeScript type checker. It needs Node 22.18 or later. It reads the base and the branch at the same time.
- **`callmap-go`** reads Go with `go/types`. It needs `go` 1.26 or later on the `PATH`, and no network. It reads the base and the branch one after the other, because one read of a large Go repo can take several GB of memory. A Go file enters the review only when the go tool builds it. So a file that imports `C` enters only when cgo is on. The go tool turns cgo off with no C compiler on the `PATH`, or with `CGO_ENABLED=0`. The checker on the page is the Go version that built `callmap-go`.

`callmap-ts` reads the nearest `tsconfig.json` above each file. It looks in the file's folder, then in each parent folder up to the repo root. The path aliases and the module resolution of that config apply to the file's imports. So in a workspace with one config for each app and no config at the repo root, a call through an app's path alias is a call. A file with no `tsconfig.json` above it gets the default options. The command never reads a `tsconfig.build.json` as the nearest config. With `--tsconfig`, the command reads that one config for every file. A `tsconfig.json` that exists and cannot be read stops the review. ADR-0041 records the rule.

When an import of the branch names a missing package, a package that resolves to no code, `callmap-ts` prints one warning on standard error. The warning gives the count of the missing packages and the first 5 names, and tells you to install the dependencies. A checkout with no `node_modules` gives this warning, because each call into a library and into a workspace package is then an open end. A relative import that finds no file, a path alias, a module of Node and a package that the checkout installed give no warning. The warning does not change the exit code. The graph document of the branch holds the list in its field `missingPackages`, so each distribution can give the same warning from the same review input.

## The output for a program

With `--print-input`, the command prints the review input on standard output, as one line of JSON. It writes no page and opens nothing. The notes and the errors stay on standard error. The VS Code extension reads the review this way:

```sh
callmap-ts review --print-input
```

## The base

To find the default branch, the command tries the head of `origin`, then the head of any other remote, then `main`, then `master`. The review reads the base commit in a temporary git worktree and removes the worktree at the end, so the checkout and the uncommitted files never move. In `callmap-ts`, the worktree links to the checkout's `node_modules` folders, so the library types resolve on the base too. The command prints the path of the page when it ends.

## The cache

The command caches the graph of the base, so a second review of the same base reads only the branch. Each distribution keeps its cache in its own folder: `$XDG_CACHE_HOME/callmap-ts/`, or `~/.cache/callmap-ts/` when the variable does not hold an absolute path, and the same for `callmap-go`.

Each entry belongs to these things. If any of them changes, the command reads the base again.

- The base commit.
- The set of scope globs. Without `--tests`, the set holds the test globs, so a review with `--tests` never uses an entry of a review without it.
- The dependency files of the language in the checkout.
- The version of the distribution.
- For `callmap-ts`, the `--tsconfig` path.

The dependency files of TypeScript are the lock files of npm, Yarn, pnpm and Bun, and every `tsconfig.json` in the checkout, in any folder. The dependency files of Go are every `go.sum` and every `go.work.sum` in the checkout, in any folder, and the `go.work` at the repo root.

The version of `callmap-ts` holds the package version, the version of its `typescript` and a hash of the extractor source that the build saw. So a new release starts with an empty cache. A run of the source in a clone uses the `typescript` version and a hash of the extractor source. `docs/command-contract.md` gives the version of `callmap-go`.

The cache never holds the graph of the branch. It keeps the 20 newest entries for each repo. A cache file that cannot be read gives a fresh read of the base. You can delete the folder at any time.

## The scope

A scope glob matches a whole path from the repo root. `*` matches inside one folder, `**` matches across folders, and `?` matches one character. A glob that starts with `!` leaves files out. Quote each glob, so that the shell does not expand it.

A backend in a subfolder of a monorepo, with its generated files left out:

```sh
callmap-ts review --tsconfig server/tsconfig.json --scope 'server/src/**' --scope '!**/*.generated.ts'
```

A Go repo with its tests:

```sh
callmap-go review --tests
```

## The test files

By default, the review reads no test file, and `--tests` reads them. A test that mocks its calls adds open ends, so it lowers the resolution rate.

A test file is a path that one of these globs matches: `**/*_test.go`, `**/*.test.*`, `**/*.spec.*`, `**/__tests__/**`, `**/test/**`, `**/tests/**` and `**/spec/**`. The command adds each glob to the scope as a `!` glob, so a `--scope` glob does not put a test file back. A folder named `test` that holds real code stays out too, and `--tests` brings it back. ADR-0029 records why.
