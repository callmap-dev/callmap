# The look of a page comes from the VS Code theme

A page of Callmap takes its colours, its fonts and the shape of its controls from VS Code. In a VS Code tab, it follows the active theme. The owner made this decision on 2026-12-27.

Callmap gets a VS Code extension, so its pages stand beside the editor, the side bar and the terminal. A page with its own colours stays white in a dark VS Code. The owner wants Callmap to look like the rest of VS Code with each theme that the user selects.

## Decisions

1. **Each colour token reads a VS Code variable.** `packages/reader-page/page/theme.css` holds the tokens, such as `--canvas` and `--edge`. VS Code gives a webview its theme as CSS variables, such as `--vscode-editor-background`. No other style file names a colour or a VS Code variable.
2. **A token has a value in each theme.** A theme can leave a variable out, and the high contrast themes leave out many. Then the token takes another variable of the same theme, never a value of the default theme.
3. **Outside VS Code, the page has the default themes of VS Code.** The page of the review command stays one HTML file. It has the values of Light 2026 and Dark 2026, and follows the light mode or the dark mode of the system.
4. **An added and a removed function have the Git colours of the theme.** A changed function has the warning colour. In Light 2026, the Git colours for "added" and "modified" are almost the same green.
5. **The syntax colours are the exception.** VS Code does not give them to a webview. The code panel has the syntax colours of Light 2026 or Dark 2026, whichever fits the mode of the theme.

## Considered options

- **A copy of one VS Code theme.** It was rejected, because it is wrong as soon as the user selects a different theme.
- **A component library.** The Webview UI Toolkit of Microsoft is deprecated. A library from the community adds a dependency to each page for a few buttons and one input field.

## Consequences

- The page needs a browser with `light-dark()` and `:has()`: Chrome 123, Firefox 121 or Safari 17.5, or a later version.
- The tests read the variables of 5 themes from `packages/reader-page/test/vscode-themes.json`, and check that each token has a colour and that the marks have contrast.
- A theme with a low contrast gives a page with a low contrast.
