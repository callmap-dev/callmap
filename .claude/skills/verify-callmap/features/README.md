# Callmap verification map

This folder is the maintained source for the checks of what a Callmap user can do. Read this index before you drive Callmap. Then use the file of the feature as the recipe.

## Baseline preconditions

- The checkout has its own packages from `npm ci`.
- These lines are at the start of each shell call, with a new name for each run:

```bash
control-callmap() { .claude/skills/verify-callmap/scripts/control-callmap.ts "$@"; }
RUN=my-change
WORK="${TMPDIR:-/tmp}/callmap-verify/$RUN"
```

- The launch command of the feature file printed its `ready:` line.
- `control-callmap doctor --run "$RUN"` has no `FAIL` line.
- You drive only a run that you launched.

## Driving conventions

- Start each recipe from a new launch, and follow its bullets in order. A later bullet can need the state of an earlier one.
- Each command is literal. Keep the quotes, because `#` and spaces are part of the names.
- Name a box by its id: `src/cart.ts#receipt` for a function, `src/orders` for a folder and `src/cart.ts` for a file.
- Name a button by its exact accessible name. The state prints the glyph of a chip before a name, such as `Δreceipt added call`. The glyph is not part of the accessible name, which is `receipt added call`. The state can also drop a space: it prints `receipt → format:10` for the button `receipt → format :10`.
- A box past the edge of the graph refuses a click. If the `edge hints` line counts a box, click the button `Fit` first.
- To find a name, run a click with a wrong name. The failure lists every element with that role.
- One line can have more than one word in the `lines` count, such as `added` and `one-of`. So the numbers can add up to more than the total.
- The text after each command is the part of the state that must be there. The state prints more lines.

## Proof and skip reporting

- Keep `transcript.txt`, and take a screenshot of each state that you claim.
- A CLI proof is the `.cli.txt` file. For a side effect, add the output of the command that shows it, such as `git status`.
- Give the feature, the sub-feature and the way in with each piece of evidence.
- If you cannot reach a path, report the command that you tried and the precondition that was missing.
- Do not report one way in as proof of another.

## Not in reach of control-callmap

The script has no command for these ways in. Report them as not driven:

- A drag of the graph, of the overview map or of the edge of a panel.
- The mouse wheel.
- The pointer over a box or a line without a click.
- A click on the empty graph.
- The dark mode.
- A review over the Diff limit of 2,000 calls, with its "Clear next hops" button.
- The editor that an editor link opens.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph about what the user sees. Then it has exactly 4 H2 sections, in this order:

1. `Sub-features` lists short ids, with one line for each behaviour.
2. `How to get to it (user POV)` lists every way in.
3. `Driving it with control-callmap` starts with `Preconditions:`. Then each labelled bullet joins one user action with the command and the result.
4. `Gotchas` lists the traps that can waste a run or make it false.

Keep implementation details out of the map. Name only user paths, stable names, the necessary state, commands and what the user can see.

## Features

- [The review command](./review-command.md) covers both CLIs: the output, the flags, the errors, the notes and the base cache.
- [The Diff view](./diff-view.md) covers the first screen of a review, the selection, the next hops and the keys.
- [The code panel](./code-panel.md) covers the code, the diff, the call lists and the editor link.
- [The views and the levels](./views-and-levels.md) covers the Whole project, Folder and Route views, the level bar and the zoom.
- [The search and the marks](./search-and-marks.md) covers the search, the legend, the resolution rate and the open ends.
