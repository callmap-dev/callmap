# Checks

```sh
npm install
npm run lint   # formatting, types, and eslint
npm test       # the whole suite
npm run test:browser
npm run test:pack
npm run test:vsix
```

`npm test` runs these tests:

- The tests of the core, from review input files, with no git and no extractor.
- The tests of `callmap-ts` in `callmap-ts/test/`, from the source. They run `callmap-ts review` on fixture repos with git history and read the page. They also run the conformance suite for TypeScript against `callmap-ts`.
- The tests of `callmap-go` in `callmap-go/test/`. They run `go install` in `callmap-go/` with `GOPROXY=off` and an empty module cache. Then they run `callmap-go review` from that install on fixture repos, read the page, and run the conformance suite for Go against it. They also fail when the copy of the test globs in `callmap-go/` differs from `packages/scope/test-globs.json`, or when the copy of the languages data file differs from `packages/scope/languages.json`.
- The tests of the VS Code extension in `callmap-vscode/test/`. They run both distributions on fixture repos, so they need `go`. A small stand-in takes the place of the module `vscode`.
- The tests of the play engine for TypeScript in `play-ts/test/`. They build the engine into a temporary folder, start it on small repos with Jest, and read its messages. They need `bwrap` 0.11 or later and a system that lets a user make a user namespace, because the engine runs a test only behind its guard.

`npm test` does not run `npm run test:browser`, `npm run test:pack` or `npm run test:vsix`.

The conformance suite runs the review command of a distribution on each fixture repo of its language. It compares the review input of the page with the expected file. Then it runs each contract case against the same review command. A contract case checks one rule of the command contract, with the same case text for each distribution. It compares the exit code, the line on standard output, the message on standard error and, where the rule changes it, the masked review input. The run fails when one fixture repo or one contract case fails. `packages/conformance/README.md` tells how the suite works and how to update an expected file.

`npm run test:browser` builds reader pages from review input files, opens them in headless Chromium and reads the place of each label on the screen. It checks the Diff, Folder and Whole project views, each in the Read, Scan and Map bands, in light mode and in dark mode. It fails when:

- A label runs past its box or its frame.
- A box name runs over its "N fn" count.
- A frame label or a "one of" label runs over a box.
- An edge hint covers a box while the graph pans.
- The zoom label has no room on either side, or changes the width of the zoom controls.
- A chip of a level box in the Map band is smaller than at the reading floor, or a box border is less than 1 px.
- In dark mode, a box border in the Map band has a contrast below 3 to 1.

The command does not download a browser. It uses the first Chromium that it finds:

1. The path in the `CALLMAP_CHROMIUM` environment variable.
2. The Chromium that Playwright keeps in its cache.
3. `chromium-browser` or `chromium` on the `PATH`.

If it finds no Chromium, the command fails and tells you how to get one.

`npm run screenshots` makes the screenshots of the README and of `docs/reader-page.md` again, from the review input files of `packages/reader-page`. It makes each one in light mode and in dark mode, and writes them to `docs/screenshots/`. It finds Chromium in the same way.

`npm run test:pack` packs `callmap-ts`. It installs the tarball with `npx` and runs `callmap-ts review` in 2 fixture repos, one with TypeScript and one with Go. It checks the page and the line that names the distribution of the other language. The tarball of `callmap-ts` may hold only the manifest, the README, the LICENSE and the built files in `dist/`. Any other file, such as a Go source file, fails the check. The install fetches `typescript` from npm, and the check needs no `go`. The `packed cli` job of the CI runs it on each pull request, and the release workflow runs it before it publishes `callmap-ts`.

`npm run test:vsix` builds the `.vsix` of the VS Code extension and unpacks it with `unzip`. It checks that the code of the extension needs no package, and runs each distribution in the `.vsix` on a fixture repo. It needs `go`. The `callmap-vscode` job of the CI runs it after the tests of the extension. No check starts VS Code, so try the `.vsix` by hand after a change to the extension.

## The CI legs of each distribution

Each pull request and each push to `master` runs `.github/workflows/ci.yml` in GitHub Actions. The `lint and test` job runs on Linux with Node 22. It runs `npm ci`, `npm run lint` and the tests of the core and of the page. Each distribution has its own job for its tests, a matrix of 2 legs on Linux. The name of a leg holds the distribution, the platform and the runtime version, so a red leg shows where the break is:

| Distribution | Current runtime                  | Runtime floor                       |
| ------------ | -------------------------------- | ----------------------------------- |
| `callmap-ts` | `callmap-ts on Linux, Node 22.x` | `callmap-ts on Linux, Node 22.18.0` |
| `callmap-go` | `callmap-go on Linux, Go 1.26.x` | `callmap-go on Linux, Go 1.26.0`    |

Each leg runs the tests of the distribution and then its conformance suite:

- A leg of `callmap-ts` runs the tests in `callmap-ts/test/`, then the conformance suite for TypeScript against `callmap-ts` in `callmap-ts/`.
- A leg of `callmap-go` fails when `callmap-go/internal/scope/test-globs.json` differs from `packages/scope/test-globs.json`, or when `callmap-go/internal/scope/languages.json` differs from `packages/scope/languages.json`. It runs the tests in `callmap-go/test/`. Then it runs `go install` in `callmap-go/` with no network, and runs the conformance suite for Go against the installed `callmap-go`.

The play engine has its own job, `play-ts on Linux`. The job installs `bubblewrap` and lifts the limit that the AppArmor of Ubuntu puts on user namespaces. Then it runs the tests in `play-ts/test/`.

The floor leg runs the floor that the manifest of the distribution declares: `engines` in `callmap-ts/package.json` and the `go` line in `callmap-go/go.mod`. A commit that raises a floor also changes the floor leg.

## The audit command and the field run command

The 2 commands are repo tools for the gates of ADR-0042, in `packages/gates/`. No distribution ships them, and they are not part of the stable surface. `packages/gates/README.md` gives each flag of each command.

- `npm run audit` reads a reader page and a seed, and writes an audit sheet. The sheet is a sample of the source lines that can hold a call, with what the graph document holds on each line. `npm run audit -- --verdicts <audit sheet>` counts the verdicts of a filled audit sheet. It exits with code 1 when a verdict is `wrong` or empty.
- `npm run field-run` reads a list file of repos with pinned commits, and the review command of one distribution. It reviews each repo and writes a field record. For each repo, the record holds the exit code, the notes, the time of a first review and of a cached review, and the resolution rate. It exits with code 1 when a repo failed.

`npm test` runs the tests of both commands in `test/audit-sheet.test.ts` and `test/field-run.test.ts`, on the fixture repos of the conformance suite. They need no network. A test of `test/field-run.test.ts` also reads each list file of `docs/research/field-repos/` with the field run command. It checks that each list holds 5 repos at full commit hashes, with the audit repo first.

## The gates of version 1.0

ADR-0042 gives each distribution 5 gates. Pass each gate again before each 1.0 tag of a distribution. Run the steps below from the root of a clone, with the released version of the distribution installed. The examples use `callmap-ts`. For `callmap-go`, use `go.json`, `go-gitea/gitea` and the command `callmap-go`.

### The audit

1. Clone the audit repo and check out its branch commit. The audit repo is the first entry of the list file in `docs/research/field-repos/`. Install its dependencies as a user does: `npm ci --ignore-scripts` for TypeScript, and `go mod download` for Go, with a `go` at the version of its `go.mod` or later.
2. Write the reader page with the released distribution: `callmap-ts review --base <base commit> --out review.html --no-open --no-cache`.
3. Pick a seed, and write the audit sheet into the research folder: `npm run audit -- review.html --seed <seed> --repo apache/echarts --distribution callmap-ts --version <version> --out docs/research/<date>-audit-of-callmap-ts/audit-sheet.md`. For a quick look at the sheet, run it first with a small `--count`.
4. Check each section by hand against the code. A call must be the right call, a one-of group must hold each implementation, and an open end must have a true open-end reason. A section where the graph document holds nothing must be a library call. Write `right` or `wrong` after `Verdict:`.
5. Count the verdicts: `npm run audit -- --verdicts docs/research/<date>-audit-of-callmap-ts/audit-sheet.md`. The gate passes when each verdict is `right`, so the command exits with code 0. Each `wrong` verdict gets an issue.
6. Commit the filled audit sheet, so that a stranger can check each verdict.

### The 5 repos and the run times

1. Run the field run on the list of the language: `npm run field-run -- --list docs/research/field-repos/typescript.json --distribution callmap-ts --version <version> --runtime "Node $(node --version | cut -c 2-)" --out docs/research/<date>-field-run-of-callmap-ts/field-record.md callmap-ts`. For `callmap-go`, `--runtime` names the Go version of `go version`. The command clones each repo, so it needs the network. It installs no dependency of a repo, so the review reads each repo as a fresh clone. The go tool of `callmap-go` uses only the module cache. So a Go module whose dependencies are not in the cache gives a note, and that note is true.
2. The 5 repos gate passes when the command exits with code 0 and each note in the record is true. Exit code 0 means that no repo crashed. Check each note by hand. A crash or a false note gets an issue.
3. Copy the time of a first review and of a cached review of the audit repo from the record to the README of the distribution. Copy with them the runtime, the processor and the system from the head of the record. ADR-0042 states these times and promises none.
4. Commit the field record.

### The use record

Each review of a real branch with a released version adds one line to the use record of the distribution in `docs/research/use-records/`. The head of each file names the columns. The gate passes at 20 lines, when each line with a wrong call or a crash links an issue, and each linked issue is closed.

### The CI

The gate passes when the 3 legs of the job of the distribution pass on the commit of the tag.
