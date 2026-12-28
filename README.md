# Callmap

Callmap is a call graph reader for an engineer who still reads code.

It reads a branch of a TypeScript or Go repo and writes one HTML page for the code review. The page shows each function that the branch added, removed or changed, with its callers and its callees. Callmap uses no AI. The type checker of the language proves each call, so the same commits always give the same page.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/diff-view-dark.png">
  <img alt="The Diff view of the review fixture, with the changed function receipt selected and its diff in the code panel." src="docs/screenshots/diff-view-light.png">
</picture>

[Open the sample page](https://callmap-dev.github.io/callmap/) to try it in the browser with no install. It shows the review fixture of this repo, and `npm run sample-page` builds it again.

## Try it

Callmap has one distribution for each language. Each one reads only its own language, so it needs no tools for other languages. Install the one for your language:

| Language                  | Distribution | Install                                                   | Needs              |
| ------------------------- | ------------ | --------------------------------------------------------- | ------------------ |
| TypeScript and JavaScript | `callmap-ts` | `npm install --global callmap-ts`, or `npx callmap-ts`    | Node 22.18 or later |
| Go                        | `callmap-go` | `go install github.com/callmap-dev/callmap/callmap-go@latest` | `go` 1.26 or later |

Check out the branch and run the review in the repo:

```sh
npx callmap-ts review
callmap-go review
```

The page opens in your browser. If the branch also has files in another language, the command prints a line that names the distribution for them. The [callmap-ts](callmap-ts/README.md) and [callmap-go](callmap-go/README.md) READMEs describe each distribution.

To read the review in VS Code on Linux, next to your files, build the [Callmap extension](callmap-vscode/README.md). It carries both distributions. It also runs the Jest or Vitest tests of a repo and shows what each call does in the old and the new code.

The npm package `@callmap/cli` with the command `callmap` is deprecated. Use `callmap-ts` in its place.

## What the page shows

- **Diff:** the changed functions and one hop of callers and callees around each. This view opens first. Over the Diff limit of 2,000 calls, it shows one folder or one file at a time, with only the changed code and its neighbours.
- **Whole project:** the folder tree one level at a time, with the count of the calls between 2 folders.
- **Folder:** the functions of one folder and the calls between them.
- **Route:** the whole call tree of one entry point.
- **Code:** a click on a function shows its code, as a diff when the branch changed it.

The page is one file with no network access, so you can attach it to a pull request. [The reader page](docs/reader-page.md) describes the views, the zoom and the keys.

## What Callmap proves

| Language                  | Checker                                      | Calls resolved | Measured on                           |
| ------------------------- | -------------------------------------------- | -------------- | ------------------------------------- |
| TypeScript and JavaScript | The TypeScript type checker                  | 96.7%          | The backend of a private app          |
| Go                        | `go/types`                                   | 97.6%          | `go-gitea/gitea` without its tests    |

Callmap never guesses a call. A call that the checker cannot prove is an open end, and the page marks it at its call site. The page also shows the resolution rate of your branch and the checker that proved its calls. [The research folder](docs/research/) holds the measurements.

## Options

Every distribution takes the same flags, except `--tsconfig`, which only `callmap-ts` takes.

```sh
callmap-ts review [<repo>] [--base <commit>] [--scope <glob>]... [--tsconfig <file>] [--out <file>] [--no-open] [--print-input] [--no-cache] [--editor vscode|jetbrains] [--tests]
```

| Argument            | What it does                                                                            | Default                                          |
| ------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `<repo>`            | The repo to review. Any folder inside it works.                                         | The current folder                               |
| `--base <commit>`   | The commit to compare the branch with.                                                  | The merge base with the default branch           |
| `--scope <glob>`    | Limits the review to the files that the glob matches. Give it once for each glob.       | Every file of the repo that git does not ignore  |
| `--scope '!<glob>'` | Leaves out the files that the glob matches, also when another glob takes them.          | Nothing left out                                 |
| `--tsconfig <file>` | `callmap-ts` only. The one TypeScript config for every file, as an absolute path or a path relative to the repo root. | Each file reads the nearest `tsconfig.json` in its folder or above it, up to the repo root |
| `--out <file>`      | Where the page is written.                                                              | `review-<repo folder>.html` in `$TMPDIR/callmap` |
| `--no-open`         | Writes the page and does not open it, for example to attach it to a merge request.      | The page opens in the browser                    |
| `--print-input`     | Prints the review input as one line of JSON, for a program. It writes no page.          | The command writes the page                      |
| `--no-cache`        | Reads the base again and does not write the cache.                                      | The base comes from the cache if it is there     |
| `--editor <name>`   | The editor that the editor link on each function opens: `vscode` or `jetbrains`.        | `vscode`                                         |
| `--tests`           | Reads the test files too.                                                               | The test files stay out                          |

For example, to review a backend in a monorepo subfolder and leave out its generated files:

```sh
callmap-ts review --tsconfig server/tsconfig.json --scope 'server/src/**' --scope '!**/*.generated.ts'
```

[The review command](docs/review-command.md) describes the base, the cache, the scope globs and the test files. [The command contract](docs/command-contract.md) holds the rule of each flag.

## Ask Claude for a review

This repo is also a Claude Code plugin marketplace. Its `callmap` plugin has a skill that runs the right distribution for the repo and opens the page. Install the plugin once in Claude Code:

```sh
/plugin install callmap --marketplace callmap-dev/callmap
```

Then ask Claude for a Callmap review of the branch. The skill needs the distribution for your language, so install it first.

## Change Callmap

- [CONTRIBUTING.md](CONTRIBUTING.md) tells how to set up a clone, and [the checks](docs/checks.md) tell how to check a change.
- [The packages](docs/packages.md) describe the core, the reader page, the distributions and the build.
- [The command contract](docs/command-contract.md) holds the rules that every distribution follows.
- [The product record](docs/product.md), [the glossary](GLOSSARY.md) and [the decisions](docs/adr/) hold the reasons.

## License

[MIT](LICENSE).
