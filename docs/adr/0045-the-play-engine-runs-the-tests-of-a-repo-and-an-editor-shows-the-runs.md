# The play engine runs the tests of a repo, and an editor shows the runs

Callmap gets a second job. The review shows where a change sits in the call graph. The play engine shows what the code does with real values. It runs the tests of the repo, records each one as a scenario, and plays a scenario again with a change of the user. The owner made this decision on 2026-12-27.

This changes ADR-0012 in part. ADR-0012 says that Callmap reads code and writes one HTML page, with no AI. Decision 8 lets the engine give a change note that an agent wrote. The `review` command stays as ADR-0012 records it. ADR-0001 stands: static analysis owns every call of the call graph.

## Decisions

1. **Callmap runs code, in its own command.** Each distribution gets the command `play`, such as `callmap-ts play`. `review` never runs the code of the repo.
2. **A scenario comes from a test.** The engine runs the tests that the repo already has, with no edit to them. It invents no input.
3. **The engine has no page.** A VS Code extension shows the runs. The files, the tabs and the terminal are already in VS Code. The map opens in a tab, and a function opens its real file in a tab next to it.
4. **The engine talks on standard input and output.** The extension starts it as a child process, and each line is one JSON message. The engine opens no port. The map sends its messages to the extension, and only the extension talks to the engine.
5. **Each language has its own engine, and all engines have the same messages.** The way to run code belongs to a language, as ADR-0009 says for the extractors. The extension does not know the language.
6. **A step and a function of the call graph have the same id.** The engine takes the ids from the graph document. A recorded call never adds a call to the call graph.
7. **The engine runs code only behind a guard.** The code cannot write to the repo, and it reaches only the addresses that the user names. When the system cannot give this guard, the engine refuses to run. One flag accepts the risk.
8. **A change note is not a fact.** A person or an agent can write the reason of a change in a notes file. The engine gives the change note with a label that says so. No change note changes a scenario, a mark or a call.
9. **The engine is not part of the stable surface.** Its command and its messages can change in any release, until a later decision. The gates of ADR-0042 do not cover it.

## Why

- **The owner lost the sense of their own codebase, because agents write the code.** A call graph shows the parts and how they connect. It does not show what happens to a real value.
- **A test is the cheapest real case.** It has a name, inputs, seeded rows and an expected result. The prototype played the tests of private Go and TypeScript repos with no edit to those repos.
- **A page in the browser is far from the work.** The owner wants to open files, keep tabs and use a terminal next to the map.
- **A test on 2026-12-27 showed that VS Code can hold it.** The prototype page and the Go server ran in code-server, which is VS Code 1.151 in a browser. The map, a new run with a call that fails, the jump to the real file and a terminal worked in one window. The page files did not change. The test did not cover the desktop program, macOS, the TypeScript server or a private repo.
- **The page needs no HTTP.** In that test, the page sent its messages to the extension. The extension still used HTTP to the server, so nobody has tried standard input and output yet.
- **A port is a risk that a child process does not have.** The engine runs any SQL that it gets. A page of another site can send a request to a local port, so the prototype needs a guard for it.
- **The guard is a decision and not a detail.** A test can send a mail or change a database when its settings point to a real service.

## Considered options

- **A page in the browser with a local server.** The prototype works this way. It was not chosen, because the owner does not want to work in a browser.
- **A fork of VS Code.** It must follow each update of VS Code, and nothing in the plan needs a change of the editor itself.
- **An editor of our own.** It must build the tabs, the search and the terminal again.
- **A Zed extension.** The owner uses Zed most of the time, but the Zed docs list no way for an extension to show a map.
- **A window next to the editor, with links in both directions.** It works with Zed and with any other editor. It was not chosen, because the owner prefers one window if VS Code can hold everything.
- **Sample inputs from the types.** An earlier text of issue 94 had them. An invented input does not show a case that the code meets.

## Consequences

- **The product record changes in the same pull request.** Its positioning names the review only. It must name the second job.
- **The glossary gets new words:** Play engine, Scenario, Step, Plan, Recording and Change note.
- **The Go engine needs a guard for the disk before its first release.** The Go prototype limits the addresses, but a test can still write to the disk.
- **macOS needs its own guard.** The TypeScript prototype uses `bwrap`, which works on Linux only. Until then, a macOS user needs the flag of decision 7.
- **A repo with no tests has no scenarios.** Callmap itself uses Vitest, and the prototype cannot play Vitest. So the first TypeScript engine cannot play Callmap.
- **The extension is a new thing to release.** It needs its own spec, its own version and its own CI job.
- **A user who does not use VS Code keeps `review` only,** until another editor or a window shows the runs.
