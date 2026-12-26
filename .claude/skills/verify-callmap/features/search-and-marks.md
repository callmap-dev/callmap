# The search and the marks

The left panel helps the reader to find a function and to hide what is not of interest. It holds the search, the legend of the marks, the resolution rate and the open ends.

## Sub-features

- `search-name` finds each function in scope by a part of its name.
- `search-open` opens a found function in the current view.
- `search-none` shows no result for an unknown name.
- `marks-hide` hides the functions with a mark and their calls.
- `marks-all-hidden` shows a message when every box is hidden.
- `rate` shows the share of the calls that the checker proved.
- `open-ends` lists the calls with no known target, by file.

## How to get to it (user POV)

- Click the field `Find a function` in the left panel, or press `/`.
- Press Enter in the field to open the first result, or click a result.
- Click a mark in the legend to hide it, and click it again to show it.
- Choose `Show all marks` in the message of an empty view.
- Click a file in the list of open ends to open or close it, and click an open end to go to its function.

## Driving it with control-callmap

Preconditions:

- `control-callmap launch --run "$RUN"` printed its `ready:` line.

- **Focus with the key.** Run `control-callmap press / --run "$RUN"`. The focus line says `Find a function`, and the search text stays empty.
- **Find.** Run `control-callmap fill --role searchbox --name "Find a function" --value RATE --run "$RUN"`. The result is `vatRate src/tax/rate.ts`. The search ignores the case of the letters.
- **Open the first result.** Run `control-callmap press Enter --run "$RUN"`. The Diff view has 13 boxes, `src/tax/rate.ts#vatRate` is selected and the code panel shows it.
- **Click a result.** Run `control-callmap fill --role searchbox --name "Find a function" --value total --run "$RUN"`. The results are `legacyTotal src/cart.ts` and `subtotal src/cart.ts`. Run `control-callmap click --role button --name "subtotal src/cart.ts" --run "$RUN"`. The selected box is `src/cart.ts#subtotal`.
- **No result.** Run `control-callmap fill --role searchbox --name "Find a function" --value volcano --run "$RUN"`. The state shows `results: none`. The page shows no message for this.
- **Search on a level.** Run `control-callmap click --role tab --name "Whole project" --run "$RUN"`, `control-callmap fill --role searchbox --name "Find a function" --value heading --run "$RUN"` and `control-callmap press Enter --run "$RUN"`. The level is `src/ > report.ts`, and `src/report.ts#heading` is selected.
- **Hide a mark.** Reload the page to remove the opened functions, with `control-callmap open "$WORK/pages/review.html" --run "$RUN"`. Run `control-callmap click --role button --name "Neighbour 6" --run "$RUN"`. The state shows `Neighbour 6 (hidden)`, 6 boxes and 3 lines.
- **Picture.** Run `control-callmap screenshot --evidence marks-hidden --run "$RUN"`. The legend row `Neighbour` is struck through, and no box has a neighbour chip.
- **Show it again.** Run `control-callmap click --role button --name "Neighbour 6" --run "$RUN"`. The view has 12 boxes and 11 lines.
- **Hide every mark.** Run `control-callmap click --role button --name "Changed 2" --run "$RUN"`, `control-callmap click --role button --name "Added 2" --run "$RUN"`, `control-callmap click --role button --name "Removed 1" --run "$RUN"` and `control-callmap click --role button --name "Neighbour 6" --run "$RUN"`. The view has 0 boxes, and the message starts with `All marks are hidden`. Run `control-callmap click --role button --name "Show all marks" --run "$RUN"`. The 12 boxes are back.
- **Marks on a level.** Run `control-callmap click --role tab --name "Whole project" --run "$RUN"` and `control-callmap click --role button --name "Added 2" --run "$RUN"`. The box `src/cart.ts` shows `1 changed, 1 removed` and no added count. Run `control-callmap click --role button --name "Added 2" --run "$RUN"` to show the mark again.
- **Resolution rate.** Read the last state. It shows `TypeScript 6.0.3 · 90.0%, 9 of 10 calls proved`.
- **Open ends.** Run `control-callmap click --role button --name "JSON.parse(raw).notify line 8 · untyped value" --run "$RUN"`. The selected box is `src/alerts.ts#relay`. Run `control-callmap click --role button --name "src/alerts.ts 1" --run "$RUN"`. The file closes, and the `open ends` line shows only `src/alerts.ts 1`.

## Gotchas

- The search matches the name of a function, not its file. It shows at most 30 results.
- In a text field, `/` is a normal character and does not move the focus.
- The name of a mark button holds its count, such as `Changed 2`. The count is the same in every view.
- A hidden mark stays hidden when you change the view. Reload the page to start with all marks.
- The TypeScript version in the resolution rate changes with the TypeScript of the repo or of `callmap-ts`.
- The resolution rate counts every call in scope. The list of open ends holds only those of this review.
