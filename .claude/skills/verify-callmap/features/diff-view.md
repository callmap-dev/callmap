# The Diff view

The Diff view is the first view of a review. It draws the changed functions and one hop around each, in file frames, with a line for each call. The reader selects a function to see its calls, and opens more of the call graph one hop at a time.

## Sub-features

- `diff-open` shows the changed functions and their neighbours when the page opens.
- `diff-checkout` names the branch, the base and the commit range in the top bar.
- `diff-select` selects a function, marks its calls and opens the code panel.
- `diff-next-hop` adds the callers and the callees of a function that the branch did not change.
- `diff-keys` moves the selection along the calls with the arrow keys.
- `diff-clear` clears the selection.
- `diff-empty` shows a message when the branch changes no function.

## How to get to it (user POV)

- Open the reader page. The Diff view is open.
- Choose the `Diff` tab from another view.
- Press the left or right arrow key on a tab.

## Driving it with control-callmap

Preconditions:

- `control-callmap launch --run "$RUN"` printed its `ready:` line.

- **First state.** Read the page. Run `control-callmap state --run "$RUN"`. The state shows `feature vs main`, `Diff (5 changed functions)`, 12 boxes and `11: 5 added, 3 removed, 2 kept, 1 open-end, 2 one-of` lines. No box is selected and the code panel is collapsed.
- **Select a function.** Click the changed function `receipt`. Run `control-callmap click --box 'src/cart.ts#receipt' --run "$RUN"`. The selected box is `src/cart.ts#receipt` and the code panel shows `receipt, src/cart.ts:8`.
- **Picture.** Run `control-callmap screenshot --evidence diff-selected --run "$RUN"`. The picture shows `receipt` filled with a blue border, blue lines to `checkout` and `format`, green and red lines to `taxed`, `legacyTotal` and `label`, and the rest faded.
- **Caller and callee.** Press the arrow keys. Run `control-callmap press ArrowLeft --run "$RUN"`. The selected box is `src/checkout.ts#checkout`. Run `control-callmap press ArrowRight --run "$RUN"`. The selected box is `src/cart.ts#receipt` again. Run `control-callmap press ArrowRight --run "$RUN"`. The selected box is `src/cart.ts#taxed`.
- **Clear.** Press Escape. Run `control-callmap press Escape --run "$RUN"`. The state shows `selected: none`. The code panel keeps the last function.
- **Next hop.** Click the neighbour `format`. Run `control-callmap click --box 'src/money.ts#format' --run "$RUN"`. The view now has 13 boxes, `src/money.ts#round` is new and has no mark, and `src/money.ts#format` is selected.
- **Key on a box.** Put the focus on a box and press Enter. Run `control-callmap press Enter --box 'src/alerts.ts#alert' --run "$RUN"`. The selected box is `src/alerts.ts#alert`.
- **Leave and return.** Run `control-callmap click --role tab --name "Whole project" --run "$RUN"` and `control-callmap click --role tab --name Diff --run "$RUN"`. The Diff view still has 13 boxes and `src/alerts.ts#alert` is still selected.
- **Tab keys.** Run `control-callmap press ArrowRight --run "$RUN"`. The view is `Whole project`. Run `control-callmap press ArrowLeft --run "$RUN"`. The view is `Diff`.
- **No change.** Make a page of a branch with no change. Run `control-callmap cli --run "$RUN" --evidence no-change -- review --no-open --base HEAD --out "$WORK/pages/no-change.html"` and `control-callmap open "$WORK/pages/no-change.html" --run "$RUN"`. The message is `No changed functions The branch changes no function against its base. Open Whole project`. Run `control-callmap click --role button --name "Open Whole project" --run "$RUN"`. The view is `Whole project`, with 7 boxes.

## Gotchas

- The arrow keys work only when the focus is on the graph. A click on a box puts it there. After a click on a tab, the same keys change the view.
- An arrow key picks one caller or callee, the one with the smallest vertical distance. The call lists of the code panel reach all of them.
- A click on a changed, added or removed function adds no box. Only a neighbour or a function with no mark opens its next hop.
- A reload removes the next hops and the selection. Use `open` to get the first state again.
- The state lists every box of the view, also a box past the edge of the graph. The `edge hints` line counts those. Click the button `Fit` before you click such a box.
