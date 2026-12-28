# Changelog

Each version of Callmap gets a section here. The changes that no version holds yet are under Unreleased.

## Unreleased

- The VS Code extension runs the tests of the repo and shows what a branch does, as ADR-0048 records. "Run the tests" in the view "Scenarios" plays each Jest test on the old code and on the new code, behind a guard. The scenarios where something differs come first. Each step shows its result, and a difference opens the old and the new values in the diff editor. A time, a random id and the order of parallel calls give no mark. The tests run only when the user asks for it.
- A VS Code extension shows the review of a branch, as ADR-0047 records. The Callmap icon opens the list of the changed functions. A click on a function selects it on the map and opens its file next to it. The extension carries `callmap-ts` and `callmap-go`. It is for Linux on x64, no store has it, and `npm run vsix` builds it.
- `callmap-ts review --print-input` and `callmap-go review --print-input` print the review input on standard output, as one line of JSON, and write no page.
- The reader page looks like VS Code, as ADR-0046 records. In a VS Code tab, it takes its colours and fonts from the active theme. In a browser, it has the colours of the default themes of VS Code, Light 2026 and Dark 2026. The page now needs Chrome 123, Firefox 121 or Safari 17.5, or a later version.
- Callmap supports Linux only, as ADR-0045 records. The CI has no macOS job. The commands still start on macOS, but nobody tests them there.
- Callmap reads only a language that has a type checker, as ADR-0043 records. Ruby has none, so Callmap no longer reads Ruby. The gem `callmap-rb`, its Ruby rules and the Ruby fixture repos go. `callmap-ts` and `callmap-go` no longer name `callmap-rb`. The test globs hold no Ruby glob, so the scope of a graph document holds none either. The commit `0163871` is the last commit with Ruby. ADR-0044 gives the rule for the next language.
- The reader page shows the warning for the missing packages below the resolution rate of the language whose branch graph document lists them. The warning gives the count and the first 5 names, and tells the reader to install the dependencies.
- `callmap-ts review` prints one warning on standard error when an import of the branch names a package that resolves to no code. The warning gives the count, the first 5 names and tells you to install the dependencies. The exit code does not change. The graph document gets the optional field `missingPackages`, the sorted names of these packages, and the format version stays the same. A relative import that finds no file, and a package that the checkout installed, are not in the list.
- In `callmap-ts`, an import of a workspace package resolves to the source of that package, as ADR-0041 records. A workspace package is a link in `node_modules` whose real path is in the repo and not in a `node_modules` folder. A file of its build folder maps to its source file with the `outDir` and the `rootDir` of its `tsconfig.json`, also when the build folder exists. A config with no `rootDir` maps as the compiler emits it: to the folder that holds each source file of the config, or to the folder of the config when it is `composite`. So a call into a workspace package is a call, and the resolution rate counts it. A package with no `outDir` resolves as the type checker resolves it.
- `callmap-ts` reads the nearest `tsconfig.json` above each file, up to the repo root, as ADR-0041 records. So a call through the path alias of one app of a workspace is a call, also when the repo has no `tsconfig.json` at its root. A file with no `tsconfig.json` above it gets the default options. `--tsconfig` names one config for every file, as before. The base cache keys each entry on every `tsconfig.json` of the checkout.
- Over the Diff limit, the Diff view shows one level at a time, as ADR-0031 records. Its levels hold only the changed functions, their neighbours and the functions that a next hop or a search opened. A review over the Diff limit opens on the Diff view, and the level bar says that the review is over the limit. The message of the Diff tab that sent the reader to the Whole project view goes away. On a level of the Diff view, "Clear next hops" removes the next hops, and the Diff view is one drawing again when it is at the limit or under it.
- `callmap` prints one line on each run that names `callmap-ts`, which replaces `@callmap/cli`. It still writes the page. This is the last release of `@callmap/cli`.
- The data block of the reader page holds the review input, format version 1: the graph documents of the base and the branch, the packed sources, the facts from git and the editor. The page computes the review when it opens, so the command runs no review. A page that does not know the format version of its review input shows a message that says which side to update. The base sources are the files that the branch changed in scope, as ADR-0038 records.
- The reader page lays out the Diff view and the Whole project view itself, with ELK in a Web Worker, so the page does not freeze. The graph shows as busy until the layout ends. The command lays out no view and no longer prints the note that a view is over the Diff limit.
- The npm package `callmap-ts` gives the command `callmap-ts`, as ADR-0036 and ADR-0040 record. It reads only the TypeScript and JavaScript files, and it prints one line for each other language in scope that names the distribution for it. It carries no Go source and no Ruby script. It keeps its base cache in `$XDG_CACHE_HOME/callmap-ts/`. A `callmap-ts/v*` tag publishes it.
- The Go module `github.com/callmap-dev/callmap/callmap-go` gives the command `callmap-go`, as ADR-0036 and ADR-0040 record. `go install github.com/callmap-dev/callmap/callmap-go@latest` installs it, and it needs no Node. It reads only the Go files, in its own process, so no build runs on the first run and a review needs no network. The checker is the Go version that built `callmap-go`. It prints one line for each other language in scope that names the distribution for it. It keeps its base cache in `$XDG_CACHE_HOME/callmap-go/`. A `callmap-go/v*` tag releases it.
- The source of the Go extractor moves from `packages/extractor-go/go/` to `callmap-go/`.
- `callmap review` also reads Ruby with the Callmap Ruby rules when `ruby` is on the `PATH`. Ripper parses each file, so the review needs no gem. A call that the rules do not prove is an open end.
- The npm package carries the Ruby extractor and its Ripper script.
- The old command `callmap` in `packages/cli`, the 3 extractor packages and the release assets go, as ADR-0040 records. The reader page gets its own package, `@callmap/reader-page`, and its tests build each page from a review input file. The TypeScript extractor moves to `callmap-ts/extractor/`. The tests of the Go extractor move to `callmap-go/test/`. A plain `v*` tag releases nothing.
- The skill `callmap-review` runs the review command of the distribution of the repo.
- The repo is a Claude Code plugin marketplace. Its plugin `callmap` holds the skill `callmap-review`, so `/plugin install callmap --marketplace callmap-dev/callmap` installs the skill with no clone.

## 0.1.1

- The `bin` field of the package names `dist/cli.js` with no `./`, so `npm publish` changes no field of the manifest.

## 0.1.0

The first version on npm.

- The command installs from npm as `@callmap/cli`, and `npx @callmap/cli review` runs it with no clone.
- `callmap review` reads a branch of a TypeScript repo with the TypeScript type checker and writes one HTML reader page for the code review. The same commits always give the same page and the same layout.
- The review also reads Go with `go/types` when `go` 1.26 or later is on the `PATH`. The package carries the source of the Go extractor, and the first review with a Go file builds it.
- `callmap review` and each extractor CLI read no test file by default, in every language. `--tests` reads them. ADR-0029 names the test globs.
- The review compares the branch with the merge base of the default branch, or with the commit of `--base`. It reads the base in a temporary git worktree, so the checkout and the uncommitted files never move.
- `--scope` limits the review to the files that a glob matches, and a glob that starts with `!` leaves files out. `--tsconfig` names the TypeScript config to read.
- `--out` names the file of the page, and `--no-open` writes the page without opening it.
- The command caches the graph of the base in `$XDG_CACHE_HOME/callmap/`, so a second review of the same base reads only the branch. `--no-cache` reads the base again.
- The reader page is one HTML file with no network access. It follows the light mode or the dark mode of the system.
- The Diff view shows each changed function inside its file frame, with its callers and its callees one hop around it. Each function carries a mark for added, removed, changed or neighbour, and the page marks each call that the branch added or removed.
- The Whole project view shows one level of the folder tree at a time. The Folder view shows one folder, and the Route view shows the call tree of one entry point.
- A click on a function selects it and opens the code panel. The panel shows the code in a read-only editor with a unified diff, and lists the callers and the callees.
- The page shows the resolution rate and lists the open ends by file. It draws each open end and each one-of call at its call site.
- The legend counts each mark, and a click on a mark hides the functions with that mark.
- The search finds any function in scope by name. Each function has an editor link for VS Code or JetBrains, which `--editor` chooses.
- The zoom controls, the overview map, the edge hints and the keys move around a large level. A level that fits at the reading floor or above opens whole, and a larger level opens at 100%.
