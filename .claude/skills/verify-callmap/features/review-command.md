# The review command

The `review` command reads a branch and its base in a git repo, writes the reader page and opens it. The user runs `callmap-ts review` for TypeScript and `callmap-go review` for Go. The path of the page goes to stdout, and each note or error goes to stderr.

## Sub-features

- `review-default` writes the page to the temp folder, prints its path and opens it.
- `review-no-open` writes the page and opens nothing.
- `review-out` writes the page to a chosen path and makes the missing folders.
- `review-base` compares with a chosen commit.
- `review-uncommitted` shows the uncommitted and the untracked files.
- `review-tests` also reads the test files.
- `review-scope` reads only the files that a glob matches.
- `review-errors` prints one message, exits with code 1 and writes no page.
- `review-notes` names the files of another language and the missing packages.
- `review-cache` keeps the call graph of the base for the next review.
- `review-go` gives the same behaviour for Go.

## How to get to it (user POV)

- Run `npx callmap-ts review` in a repo.
- Run `callmap-go review` in a repo, after `go install`.
- Give a folder inside a repo as an argument, or run the command from such a folder.
- Use the `/callmap-review` skill of the Claude Code plugin, which runs the same commands.

## Driving it with control-callmap

Preconditions:

- `control-callmap launch --run "$RUN" --go` printed its `ready:` line. The repo of the launch is `$WORK/repos/shop`, on the branch `feature`.

- **Default review.** Run the command with no flag. Run `control-callmap cli --run "$RUN" --evidence default -- review`. The exit code is 0, stdout is the path `$WORK/tmp/callmap/review-shop.html`, stderr is empty, and `opened:` holds the same path.
- **No open.** Run `control-callmap cli --run "$RUN" --evidence no-open -- review --no-open`. The exit code is 0 and `opened:` is empty.
- **Chosen path.** Run `control-callmap cli --run "$RUN" --evidence out -- review --no-open --out "$WORK/pages/new/folder/page.html"`. The exit code is 0 and stdout is that path. Run `ls "$WORK/pages/new/folder"`. It shows `page.html`.
- **Folder as an argument.** Run `control-callmap cli --run "$RUN" --evidence folder --cwd / -- review "$WORK/repos/shop/src" --no-open`. The exit code is 0 and stdout ends in `review-shop.html`, because the review reads the whole repo.
- **Repo stays clean.** Run `git -C "$WORK/repos/shop" status --short` and `git -C "$WORK/repos/shop" worktree list`. The first prints nothing. The second shows only the repo itself.
- **Chosen base.** Compare the branch with itself. Run `control-callmap cli --run "$RUN" --evidence base -- review --no-open --base HEAD --out "$WORK/pages/no-change.html"` and `control-callmap open "$WORK/pages/no-change.html" --run "$RUN"`. The page shows `feature vs HEAD`, `Diff (0 changed functions)` and the message `No changed functions`.
- **Scope.** Run `control-callmap cli --run "$RUN" --evidence scope -- review --no-open --scope src/cart.ts --scope src/money.ts --out "$WORK/pages/scope.html"` and `control-callmap open "$WORK/pages/scope.html" --run "$RUN"`. The page shows `Diff (3 changed functions)`, and each box is in `src/cart.ts` or `src/money.ts`.
- **Uncommitted change.** Make a repo with `control-callmap repo --run "$RUN" --fixture typescript/review --as edited`. Add a function with `printf 'export const half = (amount: number): number => amount / 2;\n' > "$WORK/repos/edited/src/half.ts"`. Add a test file with `mkdir "$WORK/repos/edited/test" && printf 'export const checksHalf = (): boolean => true;\n' > "$WORK/repos/edited/test/half.test.ts"`. Run `control-callmap cli --run "$RUN" --evidence uncommitted --cwd "$WORK/repos/edited" -- review --no-open --out "$WORK/pages/edited.html"` and `control-callmap open "$WORK/pages/edited.html" --run "$RUN"`. The top bar says `+ uncommitted changes`, the count is `6 changed functions`, `src/half.ts#half (added)` is there and `checksHalf` is not.
- **Test files.** Run `control-callmap cli --run "$RUN" --evidence tests --cwd "$WORK/repos/edited" -- review --tests --no-open --out "$WORK/pages/tests.html"` and `control-callmap open "$WORK/pages/tests.html" --run "$RUN"`. The count is `7 changed functions`, and `test/half.test.ts#checksHalf (added)` is there.
- **Usage error.** Run `control-callmap cli --run "$RUN" --evidence usage -- --help`. The exit code is 1, stdout is empty and stderr is the line that starts with `usage: callmap-ts review`.
- **Unknown flag.** Run `control-callmap cli --run "$RUN" --evidence flag -- review --help`. The exit code is 1 and stderr is `--help is not a flag callmap-ts review knows`.
- **Unknown base.** Run `control-callmap cli --run "$RUN" --evidence no-base -- review --no-open --base nope`. The exit code is 1 and stderr starts with `the base 'nope' is not a commit in`.
- **No repo.** Run `control-callmap cli --run "$RUN" --evidence no-repo --cwd / -- review --no-open`. The exit code is 1 and stderr is `/ is not inside a git repo`.
- **Go review.** Make a repo with `control-callmap repo --run "$RUN" --fixture go/review --as go-shop`. Run `control-callmap cli --run "$RUN" --evidence go --distribution go --cwd "$WORK/repos/go-shop" -- review`. The exit code is 0, stdout is `$WORK/tmp/callmap/review-go-shop.html` and `opened:` holds the same path. Run `control-callmap open "$WORK/tmp/callmap/review-go-shop.html" --run "$RUN"`. The page shows `Diff (9 changed functions)` and `6 of 7 calls proved`.
- **Files of another language.** Make a repo with `control-callmap repo --run "$RUN" --fixture go --as mixed`. Run `control-callmap cli --run "$RUN" --evidence note-go --distribution go --cwd "$WORK/repos/mixed" -- review --no-open`. The exit code is 0 and stderr is `callmap-go read only the Go files. Run callmap-ts review for the TypeScript files.` Run `control-callmap cli --run "$RUN" --evidence note-ts --cwd "$WORK/repos/mixed" -- review --no-open`. Stderr is `callmap-ts read only the TypeScript files. Run callmap-go review for the Go files.`
- **Missing package.** Make a repo with `control-callmap repo --run "$RUN" --fixture typescript/workspace --as workspace`. Run `control-callmap cli --run "$RUN" --evidence missing --cwd "$WORK/repos/workspace" -- review --no-open --out "$WORK/pages/workspace.html"`. The exit code is 0 and stderr names the package `sonner`. Run `control-callmap open "$WORK/pages/workspace.html" --run "$RUN"`. The message starts with `1 package finds no code: sonner.`
- **Base cache.** Make a repo with `control-callmap repo --run "$RUN" --fixture typescript/levels --as cached`. Count the cached repos with `ls "$WORK/cache/callmap-ts" | wc -l`. Run `control-callmap cli --run "$RUN" --evidence cache-off --cwd "$WORK/repos/cached" -- review --no-open --no-cache`, and count again with `ls "$WORK/cache/callmap-ts" | wc -l`. The number is the same. Run `control-callmap cli --run "$RUN" --evidence cache-on --cwd "$WORK/repos/cached" -- review --no-open`, and count again with `ls "$WORK/cache/callmap-ts" | wc -l`. The number is 1 higher.
- **Cache read.** Record the git commands of a second review. Run `GIT_TRACE="$WORK/git-trace.txt" control-callmap cli --run "$RUN" --evidence cache-hit --cwd "$WORK/repos/cached" -- review --no-open`, and then `grep -c 'git worktree' "$WORK/git-trace.txt"`. The count is 0, because the review read the base from the cache.

## Gotchas

- `opened:` is empty for `--no-open`, but also when the opener needs more than 1 second. For a proof that the page opens, `opened:` must hold the path.
- Without `--out`, 2 repos with the same folder name write the same file in the temp folder.
- `callmap-go` takes no `--tsconfig`.
- `callmap-go` has an old reader page. A Go page proves the CLI and the Go call graph, not a change of the reader page.
- `npx callmap-ts` and `go install` run the published version. The script runs the source of this checkout, so the packaging is not part of this proof. `npm run test:pack` checks the package and needs the network.
- The repos have a local `main` and no remote. The search for the base on a remote is not part of this recipe.
