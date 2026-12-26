# The code panel

The code panel stands on the right of the graph. It shows the code of the selected function, with a diff for a changed function. It also lists the callers and the callees, and it links to the place in the editor of the reader.

## Sub-features

- `code-diff` shows the removed and the added lines of a changed function.
- `code-added` shows an added function with every line added.
- `code-removed` shows a removed function with every line removed and no editor link.
- `code-kept` shows a function that did not change as plain code.
- `code-calls` lists the callers and the callees, and a click selects one.
- `code-editor-link` gives the address of the first line for VS Code or a JetBrains editor.
- `code-panel-size` collapses, opens and resizes the panel.

## How to get to it (user POV)

- Click a function in any view.
- Move to a function with the arrow keys, or press Enter on a box.
- Choose a function in the search, in the list of open ends or in the calls list of a line.
- Choose the `Open the code panel` button. Before the first selection, the panel shows a hint.

## Driving it with control-callmap

Preconditions:

- `control-callmap launch --run "$RUN"` printed its `ready:` line.

- **Empty panel.** Run `control-callmap click --role button --name "Open the code panel" --run "$RUN"`. The panel says `Click a box to read its code.`
- **Changed function.** Run `control-callmap click --box 'src/cart.ts#receipt' --run "$RUN"`. The panel shows `receipt, src/cart.ts:8`, 2 lines with `-` and 2 lines with `+`. The first pair is `const total = legacyTotal(prices);` and `const total = taxed(prices);`.
- **Editor link.** Read the `editor link` line of the same state. It is `vscode://file`, then the path of the repo, then `/src/cart.ts:8`.
- **Call lists.** Read the lists of the same state. `Called by · 1` holds `checkout`. `Calls · 4` holds `format`, `label removed call`, `legacyTotal removed call` and `taxed added call`.
- **Picture.** Run `control-callmap screenshot --evidence code-diff --run "$RUN"`. The removed lines are red and stand above the green added lines.
- **Go to a callee.** Run `control-callmap click --role button --name "taxed added call" --run "$RUN"`. The selected box is `src/cart.ts#taxed`, and the one line of code has `+`.
- **Go to a caller.** Run `control-callmap click --role button --name "receipt added call" --run "$RUN"`. The selected box is `src/cart.ts#receipt`.
- **Removed function.** Run `control-callmap click --box 'src/cart.ts#legacyTotal' --run "$RUN"`. The one line of code has `-`, the place is `src/cart.ts:6`, and the state has no `editor link` line.
- **Function with no change.** Run `control-callmap click --box 'src/cart.ts#label' --run "$RUN"`. The one line of code has no sign.
- **Open end.** Run `control-callmap click --box 'src/alerts.ts#relay' --run "$RUN"`. `Calls · 1` holds `JSON.parse(raw).notify open end`.
- **One of a group.** Run `control-callmap click --box 'src/alerts.ts#alert' --run "$RUN"`. `Calls · 3` holds `Mail.send added call one of 2` and `Sms.send added call one of 2`.
- **Collapse.** Run `control-callmap click --role button --name "Collapse the code panel" --run "$RUN"`. The state shows `code panel: collapsed`, and `src/alerts.ts#alert` is still selected. Run `control-callmap click --role button --name "Open the code panel" --run "$RUN"`. The panel shows `alert` again.
- **Resize.** Run `control-callmap press Shift --role separator --name "Width of the code panel" --run "$RUN"`. The focus line says `Width of the code panel, 392 px`. Then run `control-callmap press ArrowLeft --role separator --name "Width of the code panel" --run "$RUN"`. The focus line says `Width of the code panel, 432 px`.
- **Kept width.** Reload the page with `control-callmap open "$WORK/pages/review.html" --run "$RUN"`. Run `control-callmap click --box 'src/cart.ts#receipt' --run "$RUN"` and `control-callmap press Shift --role separator --name "Width of the code panel" --run "$RUN"`. The focus line still says 432 px.
- **JetBrains link.** Run `control-callmap cli --run "$RUN" --evidence jetbrains -- review --no-open --editor jetbrains --out "$WORK/pages/jetbrains.html"`, `control-callmap open "$WORK/pages/jetbrains.html" --run "$RUN"` and `control-callmap click --box 'src/cart.ts#receipt' --run "$RUN"`. The link is `Open in JetBrains`, and its address is `jetbrains://idea/navigate/reference?project=shop&path=src/cart.ts:7`.
- **Arrow key.** Run `control-callmap open "$WORK/pages/review.html" --run "$RUN"`, `control-callmap click --box 'src/cart.ts#receipt' --run "$RUN"` and `control-callmap press ArrowRight --run "$RUN"`. The panel shows `taxed, src/cart.ts:6`.
- **Enter on a box.** Run `control-callmap press Enter --box 'src/alerts.ts#alert' --run "$RUN"`. The panel shows `alert, src/alerts.ts:4`.
- **From the search.** Run `control-callmap fill --role searchbox --name "Find a function" --value vatRate --run "$RUN"` and `control-callmap press Enter --run "$RUN"`. The panel shows `vatRate, src/tax/rate.ts:1`.
- **From the open ends.** Run `control-callmap click --role button --name "JSON.parse(raw).notify line 8 · untyped value" --run "$RUN"`. The panel shows `relay, src/alerts.ts:7`.
- **From the calls list of a line.** Run `control-callmap click --role tab --name "Whole project" --run "$RUN"`, `control-callmap click --line src/cart.ts src/money.ts --run "$RUN"` and `control-callmap click --role button --name "receipt → format :10" --run "$RUN"`. The panel shows `receipt, src/cart.ts:8`.
- **In the Route view.** Run `control-callmap click --role tab --name Route --run "$RUN"` and `control-callmap click --box 'src/money.ts#round' --run "$RUN"`. The panel shows `round, src/money.ts:3`.
- **In the Folder view.** Run `control-callmap click --role tab --name Folder --run "$RUN"`, `control-callmap click --role button --name src/ --run "$RUN"`, `control-callmap click --role button --name Fit --run "$RUN"` and `control-callmap click --box 'src/cart.ts#taxed' --run "$RUN"`. The panel shows `taxed, src/cart.ts:6`.

## Gotchas

- The address for JetBrains holds the line number minus 1. The place `src/cart.ts:8` gives `:7`. This is not a fault.
- `control-callmap` does not click the editor link. Check its address.
- The chip of a caller or a callee is its own mark. The words `added call` and `removed call` are the mark of the call. In `Δreceipt added call`, the function changed and the call is new.
- The panel keeps its function after Escape and after a change of view. Read the `selected` line to know what is selected.
- The browser of a run keeps the width of a panel for all pages of that run. Launch a new run to test the first width.
