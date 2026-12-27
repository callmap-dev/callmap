# The extension carries the distributions and starts them as review engines

The VS Code extension shows the review of a branch. It holds no extractor and no language knowledge. It carries `callmap-ts` and `callmap-go`, starts them as child processes, and reads the review input from their standard output. This record says how.

## Decisions

1. **`--print-input` gives the review input to a program.** With this flag, `review` prints the review input as one line of JSON on standard output. It writes no page and opens no browser. Both distributions have the flag, and the command contract names it. Without the flag, `review` writes its HTML page as before.
2. **The extension is one more package of this repo.** It lives in `callmap-vscode/`. It is private, and npm never gets it.
3. **The `.vsix` carries both distributions.** `callmap-ts` is its build with the pinned `typescript` package. `callmap-go` is a program for Linux on x64, built with no C code and with no network. The user installs one file.
4. **The Node of the editor runs `callmap-ts`.** The extension starts its own `process.execPath` with `ELECTRON_RUN_AS_NODE=1`. The extractor process gets the same variable from its parent. So a review of TypeScript needs no Node on the `PATH`. The oldest VS Code is 1.104, because it is the first with Node 22.18, the floor of `callmap-ts`.
5. **The language rules of the repo choose the review engines.** The extension starts the distribution of each language whose files the branch changed. It uses `@callmap/scope` and the language rules of `callmap-ts`, and holds no copy. A repo with one language never starts the other distribution.
6. **The extension computes the list, and the page computes the map.** Both use `@callmap/review` on the same review input.
7. **The page and the extension talk with typed messages.** `packages/reader-page/page/page-messages.ts` holds each message. The page asks for a file, and the extension opens it. The extension names a function, and the page selects it. The extension opens no file outside the repo. A `vscode://` link opens VS Code also when the editor is a fork, so the page in a webview has no such link.
8. **An error of a review engine reaches the user with no change.** VS Code shows its text. The notes of a review engine go to the output channel "Callmap", and a row of the list opens it.
9. **No store gets the extension.** `npm run vsix` builds the file, and the user installs it by hand.

## New dependencies

They are for the build and the types only. No package of npm goes into the code of the extension.

- `@vscode/vsce` builds the `.vsix`. It is the tool of VS Code for this work.
- `@types/vscode` gives the types of the VS Code API. Its version is the oldest VS Code that the extension supports.

## A new kind of test

`npm run test:vsix` builds the `.vsix`, unpacks it, and runs each distribution in it on a fixture repo. The tests in `callmap-vscode/test/` run the extension with the real distributions and with a small stand-in for the module `vscode`, because only VS Code has that module.

## Considered options

- **The distributions from the `PATH`.** The `.vsix` is smaller, but the user must install 2 tools, and their versions can differ from the version of the page.
- **The extractors inside the process of the extension.** The type checker of a large repo stops the other extensions, and the Go extractor cannot run there.
- **The review input from the HTML page.** The extension can read the data block of the page that `review` writes. Then each review writes a file that nobody opens.
- **The review input in a file.** Standard output needs no name for the file and no removal of it.
- **A download of VS Code for the tests.** It gives a real module `vscode`, but each run needs a display and a large download. A person tries the `.vsix` by hand in its place.

## Consequences

- The `.vsix` is about 12 MB. Most of it is `typescript` and `callmap-go`.
- A review of Go needs `go` on the `PATH`, as it does for `callmap-go` alone.
- The `.vsix` holds no license texts for the Go modules in `callmap-go`. Add them before anyone publishes the file.
- arm64, macOS, Windows and a remote workspace need a new decision.
