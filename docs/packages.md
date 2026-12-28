# The packages

The core packages read data, and never read source code or a filesystem. See ADR-0009.

| Package                   | What it owns                                                                                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@callmap/graph-document` | The graph document an extractor emits: files, functions, calls with their one-of groups, open ends, a language and a scope                                                 |
| `@callmap/review`         | The review of a branch: the changed functions, their neighbours, the added and removed calls, their open ends and one-of groups, the resolution rate, and the graph queries of the views |
| `@callmap/review-input`   | The review input in the data block of the reader page: its type, its format version, the escape rule, the packed sources, and the read and the write of the data block |
| `@callmap/scope`          | The scope globs, the test globs and the language file rules that every walk of a repo shares                                                                                               |
| `@callmap/editor-link`    | The editor link that opens a file at a line                                                                                                                                |
| `@callmap/play`           | The messages between the extension and a play engine, the recording of a scenario, and the comparison of 2 recordings without the noise |

The reader page has a package of its own.

| Package                 | What it owns                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `@callmap/reader-page`  | The page script, the page style, the layout of every view with ELK, and the build of the page template |

The page script lives in `packages/reader-page/page/`. It reads the review input from the data block, computes the review with `@callmap/review` and lays out every view, as ADR-0037 records. The page draws every view as SVG.

`npm run build` bundles the page script with `elkjs` once, and writes the page template `packages/reader-page/dist/page-template.html`. The page template is the HTML shell of the reader page, with the page style and the page script inlined. Its data block holds the marker `{{CALLMAP_REVIEW_INPUT}}`. A distribution writes each page from the page template and the escaped review input. In a test or a build, `pageTemplate` in `packages/reader-page/build/` builds the page template, so a test always sees the current page.

The page script has these modules:

- `page/levels.ts` builds the boxes and the lines of each level.
- The layout module, `page/layout.ts`, holds the ELK options, keeps the layout for each choice of the reader and marks the graph busy. It runs ELK in a Web Worker, from the worker source that the build inlines as a fixed string. Where the browser has no `Worker`, as in JSDOM, it runs ELK in the page thread.
- Each view is one module in `packages/reader-page/page/views/`: a pure function from the page data to frames, boxes and lines.
- Each new part of the page is one module in `packages/reader-page/page/parts/` that default-exports a `PagePart`. The build loads each part in name order, so a new part needs no change to another file.

The tests of the reader page build each page from a review input file, with no git and no extractor. A review input file holds a review input as the conformance suite writes it: the sources unpacked, the keys in sorted order, and the commits, the repo root and the checker version masked. The expected files of the conformance suite are review input files. `packages/reader-page/review-inputs/` holds the others that the tests need.

`@callmap/conformance` is the conformance suite. [Checks](checks.md) tells what it runs and compares.

## The distributions

Each distribution reads git, runs its extractor, keeps the base cache and writes the review input into the page template. Each one lives in its own folder at the repo root, as ADR-0040 records. `docs/command-contract.md` gives the rules that each one follows.

The distribution `callmap-ts` lives in `callmap-ts/`, an npm workspace of the repo. Its thin CLI is in `callmap-ts/src/`: the arguments, git, the base cache, the page writer and the review command. Its TypeScript extractor is in `callmap-ts/extractor/`, and the command runs it as a process of its own. The extractor resolves each call with the TypeScript type checker. `npm run build` writes `callmap-ts/dist/`: the command, the TypeScript extractor and the page template from the build of the same commit. Git holds no copy of the page template. The package pins `typescript` and bundles everything else, such as `elkjs` and the `@callmap/*` packages. It carries no Go source. A `callmap-ts/v*` tag publishes it.

The distribution `callmap-go` is the Go module `github.com/callmap-dev/callmap/callmap-go` in `callmap-go/`. Its main package at the root of the module is the review command `callmap-go`. The Go extractor is its package `internal/extractor`, and the command runs it in its own process, so no build runs on the first run. The extractor resolves each call with `go/types`. Its package `internal/scope` holds the scope globs, the test globs and the language file rules. The module commits a copy of the page template, of `packages/scope/test-globs.json` and of `packages/scope/languages.json` for `go:embed`, because `go install` builds from the files of the module only. A `callmap-go/v*` tag releases it. `callmap-go/README.md` tells how to prepare a release.

## The VS Code extension

The extension lives in `callmap-vscode/`, an npm workspace of the repo. It carries both distributions and starts them as review engines, as ADR-0047 records. It also carries the play engine from `play-ts/`, as ADR-0048 records. It holds no language knowledge.

- `src/changed-languages.ts` finds the base, the changed files and the languages that the branch changed, with the git code and the language rules of `callmap-ts`.
- `src/engine.ts` starts a review engine with `review --print-input` and reads the review input.
- `src/callmap.ts` holds the commands. `src/function-list.ts` holds the function list, and `src/review-maps.ts` holds the maps.
- `src/scenarios.ts` holds the commands of the tests. `src/play-engine.ts` starts a play engine and talks with it, and `src/play-settings.ts` reads the settings.
- `src/test-run.ts` keeps the scenarios of one run and compares them. `src/scenario-rows.ts` makes the rows of the scenario list, `src/scenario-items.ts` gives each row its text and its icon, and `src/scenario-list.ts` is the view.
- `src/step-documents.ts` opens the old and the new values of a step in the diff editor.
- `build.ts` bundles the extension into one file, and puts the page template, both distributions and the play engine next to it. `callmap-ts` and the play engine share one copy of `typescript`.

The page finds out in `packages/reader-page/page/webview-host.ts` that it runs in VS Code. `page/page-messages.ts` holds each message between the page and the extension.

## The guard over the imports

`test/core-is-language-blind-and-pure.test.ts` reads the imports of the core packages, of the reader page and of `callmap-ts`:

- It holds the core away from the filesystem and from any language name.
- It keeps the page script off every Node built-in.
- It holds the TypeScript extractor to the opposite.
- It keeps the command of `callmap-ts` from parsing any source.
- It keeps every language name out of the VS Code extension.

## The extractors

An extractor reads a repo and writes its graph document. Like the review command, it reads no test file without `--tests`. The TypeScript extractor runs as its own process:

```sh
node callmap-ts/extractor/cli.ts <repo> [--scope <glob>]... [--tsconfig <path>] [--tests]
```

For its tests in `callmap-go/test/`, the Go extractor of `callmap-go` also builds as its own process, `callmap-go/cmd/callmap-extract-go`. It needs `go` 1.26 or later, because its vendored `golang.org/x/tools` v0.52.0 needs it. It loads the repo with `golang.org/x/tools/go/packages`. It runs the go tool with `GOPROXY=off` and `GOTOOLCHAIN=local`, so it needs no network.

Test each extractor against files on disk. The TypeScript extractor commits small fixture repos in `callmap-ts/fixture/`, `callmap-ts/fixture-calls/` and `callmap-ts/fixture-resolution/`. The tests of the Go extractor write a throwaway repo for each case. The tests of each distribution build fixture repos with git history from `test/fixture-repos/`.
