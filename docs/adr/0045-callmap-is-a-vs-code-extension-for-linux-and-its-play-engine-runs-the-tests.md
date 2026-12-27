# Callmap is a VS Code extension for Linux, and its play engine runs the tests

Callmap becomes a VS Code extension, for Linux only. The extension has 2 jobs. The review shows where a change sits in the call graph. The play engine shows what the code does with real values. It runs the tests of the repo, records each one as a scenario, and plays a scenario again with a change of the user. The owner made these decisions on 2026-12-27.

This changes ADR-0012 in part. ADR-0012 says that Callmap reads code and writes one HTML page, with no AI. The page goes, Callmap also runs code, and decision 10 lets the engine give a change note that an agent wrote. ADR-0001 stands: static analysis owns every call of the call graph.

This also changes ADR-0021, ADR-0036, ADR-0040 and ADR-0042 where they make a distribution the product, and decision 9 of ADR-0042, which promises macOS.

## Decisions

### The product

1. **The VS Code extension is the only product.** It shows the review and the play engine. The files, the tabs and the terminal are already in VS Code. The map opens in a tab, and a function opens its real file in a tab next to it.
2. **The one-file HTML page and the 2 distributions go last.** The reader page of `review`, the npm package `callmap-ts` and the Go module `callmap-go` stay until the extension does their work. Then they go.
3. **Callmap supports Linux only.** The CI has no macOS job. No guard, no path and no fix is for macOS or Windows.

### The play engine

4. **Callmap runs code only for a play.** A review never runs the code of the repo.
5. **A scenario comes from a test.** The engine runs the tests that the repo already has, with no edit to them. It invents no input.
6. **The engine has no page, and it talks on standard input and output.** The extension starts it as a child process, and each line is one JSON message. The engine opens no port. The map sends its messages to the extension, and only the extension talks to the engine.
7. **Each language has its own engine, and all engines have the same messages.** The way to run code belongs to a language, as ADR-0009 says for the extractors. The extension does not know the language.
8. **A step and a function of the call graph have the same id.** The engine takes the ids from the graph document. A recorded call never adds a call to the call graph.
9. **The engine runs code only behind a guard.** The code cannot write to the repo, and it reaches only the addresses that the user names. When the system cannot give this guard, the engine refuses to run. One flag accepts the risk.
10. **A change note is not a fact.** A person or an agent can write the reason of a change in a notes file. The engine gives the change note with a label that says so. No change note changes a scenario, a mark or a call.

## Why

- **The owner lost the sense of their own codebase, because agents write the code.** A call graph shows the parts and how they connect. It does not show what happens to a real value.
- **A page in the browser is far from the work.** The owner wants to open files, keep tabs and use a terminal next to the map.
- **2 products cost twice.** A page for the browser and a page for VS Code need 2 looks, 2 sets of tests and 2 releases, for one maintainer.
- **The owner uses Linux.** The guard of the TypeScript prototype is `bwrap`, which works on Linux only. macOS needs a second guard and a CI machine that GitHub often does not have free.
- **A test is the cheapest real case.** It has a name, inputs, seeded rows and an expected result. The prototype played the tests of private Go and TypeScript repos with no edit to those repos.
- **A test on 2026-12-27 showed that VS Code can hold the play engine.** The prototype page and the Go server ran in code-server, which is VS Code 1.151 in a browser. The map, a new run with a call that fails, the jump to the real file and a terminal worked in one window. The page files did not change. The test did not cover the desktop program, the TypeScript server, a private repo or the review.
- **The page needs no HTTP.** In that test, the page sent its messages to the extension. The extension still used HTTP to the server, so nobody has tried standard input and output yet.
- **A port is a risk that a child process does not have.** The engine runs any SQL that it gets. A page of another site can send a request to a local port, so the prototype needs a guard for it.
- **The guard is a decision and not a detail.** A test can send a mail or change a database when its settings point to a real service.

## Considered options

- **The extension for the play engine only, and the HTML page for the review.** An earlier text of this record had it. The owner chose one product.
- **A page in the browser with a local server.** The prototype works this way. It was not chosen, because the owner does not want to work in a browser.
- **A fork of VS Code.** It must follow each update of VS Code, and nothing in the plan needs a change of the editor itself.
- **An editor of our own.** It must build the tabs, the search and the terminal again.
- **A Zed extension.** The owner uses Zed most of the time, but the Zed docs list no way for an extension to show a map.
- **A window next to the editor, with links in both directions.** It works with Zed and with any other editor. It was not chosen, because the owner prefers one window if VS Code can hold everything.
- **macOS later.** It keeps a promise that nobody works on. A new ADR can add macOS when a user needs it.
- **Sample inputs from the types.** An earlier text of issue 94 had them. An invented input does not show a case that the code meets.

## Consequences

- **A review is no longer a file.** Nobody can send it with a pull request, and a person with no VS Code cannot open it.
- **A script or a CI job cannot run `review` after decision 2.** The stable surface of ADR-0042 then has no user.
- **Version 1.0 needs a new definition.** ADR-0042 defines it for each distribution, with gates that review through the CLI. Issues 63 and 64 follow that definition. A later ADR defines 1.0 of the extension.
- **The released versions stay on their registries.** They get no new version after decision 2.
- **The extension needs its own spec.** The spec tells how the extension carries the extractors and the engines, because a user of VS Code installs one thing.
- **The Go engine needs a guard for the disk before its first release.** The Go prototype limits the addresses, but a test can still write to the disk.
- **A repo with no tests has no scenarios.** Callmap itself uses Vitest, and the prototype cannot play Vitest. So the first TypeScript engine cannot play Callmap.
- **The code that opens a page on macOS and Windows stays for now.** It goes with the `review` command.
