# The views and the levels

The reader can leave the Diff view and read the whole repo. The Whole project view shows one level of the folder tree at a time. The Folder view shows the functions of one folder. The Route view shows the call tree of one entry point. The zoom controls work in every view.

## Sub-features

- `level-open` opens a folder or a file of the Whole project view.
- `level-up` goes back with the level bar.
- `level-line` lists the calls behind one line.
- `folder-pick` draws the functions of a folder and one hop outside it.
- `route-pick` draws the call tree of an entry point.
- `zoom` changes the zoom with the controls and the keys.
- `overview` moves the graph with the edge hints and the overview map.
- `left-panel` collapses and opens the left panel.

## How to get to it (user POV)

- Choose a tab: `Whole project`, `Folder` or `Route`.
- Press the left or right arrow key on a tab.
- Choose `Open Whole project` on the page of a branch with no changed function.
- In the Whole project view, click a box, press Enter on a box, or choose a name in the level bar.
- Click a line, or press Enter on a line, to list its calls.
- Use the zoom controls, or press `f` and `0` on the graph.

## Driving it with control-callmap

Preconditions:

- `control-callmap launch --run "$RUN" --fixture typescript/levels` printed its `ready:` line.

- **Top level.** Run `control-callmap click --role tab --name "Whole project" --run "$RUN"`. The level is `src/ (5 boxes · 5 lines)`. The box `src/orders` has `2 changed, 1 added`.
- **Open a folder.** Run `control-callmap click --box src/orders --run "$RUN"`. The level is `src/ > orders/ (5 boxes · 6 lines)`. The boxes `src/money`, `src/notify` and `src/shipping/carriers` are outside boxes.
- **Picture.** Run `control-callmap screenshot --evidence level-orders --run "$RUN"`. The folder frame `src/orders` holds `api/` and `service/`, and the outside boxes stand outside it.
- **Calls of a line.** Run `control-callmap click --line src/orders/service src/money --run "$RUN"`. The state has a `calls list` line for `2 calls from src/orders/service to src/money`. Run `control-callmap press Escape --run "$RUN"`. The `calls list` line is gone.
- **Go to a call.** Run `control-callmap press Enter --role button --name "2 calls from src/orders/service to src/money" --run "$RUN"`. The same list opens. Click its first row with `control-callmap click --role button --name "book → round :7" --run "$RUN"`. The level ends in `book.ts`, and `src/orders/service/book.ts#book` is selected.
- **Go up.** Run `control-callmap click --role button --name "Up one level" --run "$RUN"`. The level ends in `service/`. Run `control-callmap click --role button --name "src/" --run "$RUN"`. The level is `src/` again.
- **Open a file with the keyboard.** Run `control-callmap press Enter --box src/tax/rate.ts --run "$RUN"`. The level is `src/ > tax/rate.ts`, with the function `src/tax/rate.ts#taxOf` and the outside box `src/money`.
- **Folder view.** Run `control-callmap click --role tab --name Folder --run "$RUN"`. The view has 0 boxes. Run `control-callmap click --role button --name "src/orders/" --run "$RUN"`. The state shows `picked: src/orders/`, 10 boxes and 9 lines. The 5 functions of other folders have the word `outside`.
- **Route view.** Run `control-callmap click --role tab --name Route --run "$RUN"`. The first entry point is picked: `relay src/notify/sms.ts reaches a change`. Run `control-callmap click --role button --name "placeOrder src/orders/api/place.ts reaches a change" --run "$RUN"`. The picked entry point is `placeOrder`, and its box is there.
- **Zoom controls.** Run `control-callmap click --role tab --name Diff --run "$RUN"`. Then run `control-callmap click --role button --name "Zoom in" --run "$RUN"`, `control-callmap click --role button --name "Zoom out" --run "$RUN"` and `control-callmap click --role button --name Fit --run "$RUN"`. The zoom goes up, goes down, and then shows the whole level with no edge hint.
- **Zoom keys.** Run `control-callmap press 0 --box 'src/orders/api/place.ts#placeOrder' --run "$RUN"`. The zoom is `100%`. Run `control-callmap press f --run "$RUN"`. The zoom is the same as after `Fit`.
- **Overview.** Reload the page with `control-callmap open "$WORK/pages/review.html" --run "$RUN"`. Open the code panel, so that the level is larger than the graph, with `control-callmap click --box 'src/orders/api/place.ts#placeOrder' --run "$RUN"`. The `edge hints` line says `6 more boxes to the right`. Run `control-callmap click --role button --name "6 more boxes to the right" --run "$RUN"`. The graph moves, and the `edge hints` line changes. Run `control-callmap click --role img --name "Overview map" --run "$RUN"`. The graph moves to the middle of the level, and the `edge hints` line changes again.
- **Left panel.** Run `control-callmap click --role button --name "Collapse the left panel" --run "$RUN"`. The state shows `left panel: collapsed`. Run `control-callmap click --role button --name "Open the left panel" --run "$RUN"`. The marks and the search are there again.

## Gotchas

- A calls list that opens with the keyboard stands at the top right of the graph and covers `Up one level`. Press Escape to close it before you click that button.
- A press on `0` or `f` does nothing after a click on a button, because the focus is then on the button. Name a box with the key.
- A folder with one file shows as the box of that file, such as `src/tax/rate.ts`. A chain of folders with one child shows as one box, such as `src/shipping/carriers`.
- A line of the Whole project view joins folders or files. A line on a file level can join functions and has no calls list.
- The zoom label says `Overview` below 92%. At a low zoom, a box shows fewer counts, so read the counts at 92% or more.
- The overview map shows only when the level is larger than the graph.
- The lists `Folders` and `Entry points` are in the left panel only while their view is open.
- "Clear next hops" is in the level bar of the Diff view only for a review over the Diff limit. No fixture is that large.
