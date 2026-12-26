---
name: verify-callmap
description: Run the real Callmap and prove a change in it. Drives the callmap-ts and callmap-go review commands on a disposable repo, and the reader page in a headless Chromium, and keeps the evidence. Use after a change to a CLI, an extractor or the reader page, before you say that it works, or when you must see what the reader sees.
---

# Verify Callmap

Callmap has 2 surfaces that a user touches. The first is the `review` command of `callmap-ts` and of `callmap-go`. The second is the reader page that the command writes: one HTML file that opens from the disk, with no server.

This skill drives both with one script, `scripts/control-callmap.ts`. The tests of the repo check the parts. This skill checks the whole path of the user, from the command to the page.

Run each command from the root of the checkout. Put these lines at the start of each shell call, because a new shell keeps no function and no variable:

```bash
control-callmap() { .claude/skills/verify-callmap/scripts/control-callmap.ts "$@"; }
RUN=my-change
WORK="${TMPDIR:-/tmp}/callmap-verify/$RUN"
```

`RUN` is the name of your run. Choose a new name for each run.

## Launch

In a new checkout or a new worktree, install the packages once:

```bash
npm ci
```

Then launch a run:

```bash
control-callmap launch --run "$RUN"
```

The launch takes about 5 seconds. It makes a disposable git repo from a fixture, runs `callmap-ts review` from the source on it, starts one headless Chromium and opens the reader page. You need no build, because `callmap-ts/src/cli.ts` bundles the page from its source on each run.

The run is ready when the last line says `ready: run '<name>' shows the reader page of <commit>`. If the launch fails, it stops the browser and removes the folder of the run.

- `--fixture <fixture>` chooses the repo. The default is `typescript/review`, and `typescript/levels` has more folders. A wrong name prints the full list.
- `--go` also builds `callmap-go` into the folder of the run. It uses the vendored packages and no network.

The browser comes from the Playwright cache. If none is there, the error tells you how to install one or how to name one with `CALLMAP_CHROMIUM`.

End each run with the command in "Cleanup".

## Doctor

```bash
control-callmap doctor --run "$RUN"
```

The doctor changes nothing. It prints one line for each check, and it exits with code 1 if a check fails. Run it first when a result surprises you.

| Check | What to do on `FAIL` |
| --- | --- |
| Node is 22.18 or later | Change the Node version. |
| The packages come from this checkout | Run `npm ci` in this checkout. |
| The browser process and its debugging port belong to this run | Clean up and launch again. |
| The browser shows the open page of this run, and the page has settled | Open the page again. |
| The page comes from the current source | You changed the source after the command made the page. Make a new page with `cli` and open it. |

The line `warn callmap-go holds an older page template` is normal between releases. Read "Traps".

## Drive

Read [`features/README.md`](features/README.md) first. Then follow the file of the feature that you changed. The commands are these:

| Command | What it does |
| --- | --- |
| `repo --fixture <fixture> --as <name>` | Makes one more disposable repo and prints its path. |
| `cli [--distribution ts\|go] [--cwd <folder>] --evidence <name> -- <arguments>` | Runs the real CLI. The default folder is the repo of the launch. It exits with the exit code of the CLI. |
| `open <page.html>` | Opens a page in the browser of the run. Opening the same page again reloads it. |
| `click --role <role> --name <name>` | Clicks the one element with this role and this exact name. |
| `click --box <id>` | Clicks a box of the graph, such as `src/cart.ts#receipt` or `src/orders`. |
| `click --line <from> <to>` | Clicks the line between 2 boxes. |
| `fill --role searchbox --name "Find a function" --value <text>` | Fills a text field. |
| `press <key>` | Presses a key where the focus is. With a target, it puts the focus there first. |
| `state` | Prints what the page shows. |
| `snapshot --evidence <name>` | Writes the ARIA tree of the page. |
| `screenshot --evidence <name>` | Writes a picture of the page, 1600 by 1000 pixels. |

Each page command waits until the page has settled, and then prints the state: the view, the level, the boxes, the lines, the selected box, the marks, the messages and the code panel. The browser keeps the selection, the focus and the zoom between commands.

If a target has no match or more than one match, the command fails and lists what the page shows. The usual exit code of such a failure is 2.

Prove a change of the reader page through `callmap-ts`. The page of `callmap-go` is a committed copy that changes only in a release, so it does not show your change.

You can have many runs side by side, also from other worktrees. Each run has its own name, repos, base cache, temp folder, browser profile and port. Send the commands of one run one after the other, because they share one page. Never drive a run that you did not launch.

## Evidence

The evidence of a run is in `out/verify-callmap/<run>/` in the checkout. Git ignores `out/`, and the cleanup does not touch it. If you remove the worktree, you remove its evidence too, so copy the evidence first.

- `transcript.txt` holds each command of the run except `doctor` and `cleanup`, with its output and its failures.
- `<name>.cli.txt` holds the command, the folder, the source version, the exit code, stdout, stderr and the files that the CLI gave to the system opener.
- `<name>.aria.txt` holds the ARIA tree.
- `<name>.png` holds the picture.

The script never writes over evidence. Choose a new name for each file.

A proof meets these rules:

- Use the path of the user: the CLI, a click or a key. Do not call the functions of the page, and do not edit the data block of a page.
- Capture the action and the state after it, not only the last state. The transcript does this for you.
- Check the side effects too: the page file that the CLI wrote, stderr, the exit code, and `git status` and `git worktree list` of the reviewed repo.
- Look at the picture. The state lists a box that is past the edge of the graph, and it does not see an overlap or a wrong colour.
- For a bug fix, show the bug on the old source first, in a second worktree with its own run.
- Do not replace a part with a mock. The opener is the only replaced part. It records the file, so that no tab opens in the browser of the user.
- If the map lists more than one way to reach a feature, drive each way. Report each way that you did not drive, with the reason.

These are the observed effects of the 2 flags that make a run quieter:

- `--no-open` skips only the system opener. The command still writes the page and the base cache.
- `--no-cache` does not read or write the base cache. The command reads the base in a temporary git worktree and removes the worktree after the read. Without the flag, the first review of a base does the same, and a second review of that base makes no worktree.

## Cleanup

```bash
control-callmap cleanup --run "$RUN"
```

The cleanup stops the browser of the run, removes `$WORK` and prints the evidence folder. It checks that the recorded process is the browser of this run before it stops it. You can run it twice. If someone stopped a launch in the middle, wait 5 seconds and then run it, because a review that still runs can write its page again.

Run it after each failed try too. Never stop a browser by its process name, because the user can have a Chromium of their own.

## Helpers

`scripts/control-callmap.ts` is the only file that you run. Without a command, it prints its usage. Node runs it with no build. The other files in `scripts/` are its parts:

| File | What it holds |
| --- | --- |
| `run-folder.ts` | The folders and the state file of a run, and the version of the source |
| `callmap-cli.ts` | The run of each CLI and the recording opener |
| `fixture-repos.ts` | The disposable repos |
| `browser-process.ts` | The start and the stop of Chromium |
| `reader-page.ts` | The connection to the page and the wait until it settles |
| `target.ts` | The search for the one element to click |
| `page-state.ts` | The text of `state` |
| `doctor.ts` | The checks of `doctor` |

`npm run lint` does not read `.claude/`. After a change to a script, check its types:

```bash
npx tsc --noEmit --ignoreConfig --target ES2023 --lib ES2023,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --moduleDetection force --types node --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --verbatimModuleSyntax --erasableSyntaxOnly --allowImportingTsExtensions --skipLibCheck .claude/skills/verify-callmap/scripts/*.ts
```

## Traps

- **The page of `callmap-go` is old.** `callmap-go/page-template.html` changes only in a release pull request. Do not copy a new page template over it for a proof.
- **A `callmap-ts` on your `PATH` can be a link to another clone.** It runs the built `dist/` folder of that clone. Use `control-callmap cli`.
- **An open page does not change.** After a source change or a new `cli` run with the same `--out`, open the page again.
- **A review of `main` itself shows no change.** The base is the merge base of `HEAD` and `main`. Use a fixture repo, or give `--base`.
- **Test files stay out.** A change in a test file or in a folder such as `test/` shows only with `--tests`.
- **The branch is the working tree.** Uncommitted and untracked files are part of the review. A page that you write into the repo with a relative `--out` makes the top bar say "+ uncommitted changes".
- **The editor link goes to another program.** The script does not follow it. In headless Chromium, that click opens a dialog that no one can see, and the page then ignores each later click. Check the address in the `editor link` line.
- **The sample page and the browser tests use stored review inputs.** `npm run sample-page` and `npm run test:browser` do not run a CLI, git or an extractor.
- **`npm run screenshots` writes over tracked files** in `docs/screenshots/`. Use `control-callmap screenshot`.
