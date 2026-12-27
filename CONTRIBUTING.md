# Contributing to Callmap

Callmap is a call graph reader for an engineer who still reads code.

## Install

Callmap needs Node 22.18 or later. Install the dependencies from the root of a clone:

```sh
npm install
```

The tests of `callmap-go` need `go` on the `PATH`, at the version that `callmap-go/go.mod` declares.

To try a change to `callmap-ts` on another repo, link the `callmap-ts` command to the clone:

```sh
npm link -w callmap-ts
```

The linked command runs the build in `callmap-ts/dist/`. `npm install` makes that build, so run `npm run build` after each change and each `git pull`. `npm unlink -g callmap-ts` removes the link. The tests run the source in `callmap-ts/src/`, so they need no build.

To try `callmap-go`, run `go install .` in `callmap-go/`.

To try the VS Code extension, run `npm run vsix` and install `callmap-vscode/out/callmap-linux-x64.vsix`. [Its README](callmap-vscode/README.md) gives the command.

## Check a change

Run these checks before you open a pull request:

```sh
npm run lint
npm test
npm run test:browser
```

- `npm run lint` checks the format with Prettier, the types with `tsc` and the code with ESLint. `npm run format` fixes the format.
- `npm test` runs the whole suite with Vitest.
- `npm run test:browser` checks the reader page in headless Chromium. Run it when you change `packages/reader-page`.
- `npm run screenshots` makes the README screenshots again. Run it when you change the look of the reader page.

The last 2 commands need a Chromium. [docs/checks.md](docs/checks.md) describes each check and tells where the commands find a Chromium.

## The check on a pull request

Each pull request and each push to `master` runs the checks of `.github/workflows/ci.yml` in GitHub Actions. [The CI legs of each distribution](docs/checks.md#the-ci-legs-of-each-distribution) tells what each check runs. These checks do not run `npm run test:browser`, so run it on your machine.

## Issues and triage

Open an issue with the bug template or the idea template. Each template has the headings `## Problem`, `## What to do` and `## Acceptance criteria`, and gives the issue the `needs-triage` label. The bug template also adds the `bug` label, and the idea template adds the `enhancement` label. These 2 labels name the kind of issue, and they stay on the issue after the triage. The maintainer changes the triage label to one of these:

| Label             | Meaning                                                  |
| ----------------- | -------------------------------------------------------- |
| `needs-triage`    | The maintainer must read the issue and decide.           |
| `needs-info`      | The issue waits for more information from the reporter.  |
| `ready-for-agent` | The issue is fully specified, and an agent can build it. |
| `ready-for-human` | The issue needs a human decision or human hands.         |
| `wontfix`         | The issue will not be done.                              |

`docs/agents/triage-labels.md` maps these labels for the agent skills.

To report a security problem, follow `SECURITY.md`. Do not open an issue.

## Branches and commits

Name a branch for its issue: `issue/<number>-<slug>`, for example `issue/49-contributing`.

A spec with several tickets uses one integration branch, `spec/<number>-<slug>`, for example `spec/70-open-source-release`. Each ticket branch merges into it, and one pull request merges it into `master`.

Start each commit subject with a prefix for the part that it changes, then one sentence in the present tense:

```
<prefix>: <one sentence in the present tense>
```

The git log uses these prefixes:

- `page:` for the reader page in `packages/reader-page`.
- `callmap-ts:` for the distribution `callmap-ts` in `callmap-ts/`.
- `callmap-go:` for the distribution `callmap-go` in `callmap-go/`.
- `callmap-vscode:` for the VS Code extension in `callmap-vscode/`.
- `core:` for the core packages, such as `@callmap/review` and `@callmap/graph-document`, and for the conformance suite.
- `docs:` for the README, the ADRs, the glossary and the other records.
- `ci:`, `test:` and `chore:` for the workflow, the shared tests and the repo setup.

For example: `docs: the glossary moves from CONTEXT.md to GLOSSARY.md`.

## Words and decisions

- [CODING_STANDARDS.md](CODING_STANDARDS.md) holds the rules that a review checks.
- [GLOSSARY.md](GLOSSARY.md) holds the words of the project. Use its words in code, tests, docs and commits.
- [docs/adr/](docs/adr/) holds the architectural decisions. Read the ADRs for the part that you change. Nobody rewrites a settled ADR, so a new decision gets a new ADR. A fix to a link or a pointer in a settled ADR is allowed, because it does not change the decision.

## License

Callmap uses the MIT license in `LICENSE`. A contribution to this repo comes in under the same license.
