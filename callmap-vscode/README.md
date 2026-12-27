# Callmap for VS Code

Callmap is a call graph reader for an engineer who still reads code. This extension shows the review of a branch in VS Code, for TypeScript, JavaScript and Go.

## Install

The extension is one `.vsix` file for Linux on x64. No store has it. Build it from the root of a clone of the repo, with `go` 1.26 or later on the `PATH`:

```sh
npm install
npm run vsix
```

The command writes `callmap-vscode/out/callmap-linux-x64.vsix`. Install the file with "Extensions: Install from VSIX..." in the Command Palette, or with this command:

```sh
code --install-extension callmap-vscode/out/callmap-linux-x64.vsix
```

VS Code 1.104 or later can run it. A review of TypeScript needs no Node.js on the computer. A review of Go needs `go` 1.26 or later on the `PATH`.

## Review a branch

1. Open the folder of a git repo, and check out the branch.
2. Click the Callmap icon in the activity bar. The list shows each function that the branch added, removed or changed, below its file.
3. Click a function. The map selects it, and its file opens at its line next to the map.

- "Callmap: Open the review" opens the map. A branch that changed 2 languages has one map for each.
- "Callmap: Refresh the review" reads the branch again. The 2 buttons at the top of the list do the same.
- "Open the file" in the code panel of the map opens the file of the function. A removed function has no file, so only the map shows it.
- An error of a review shows as a message and above the list. The notes of a review are in the output channel "Callmap". The last line of the list opens it.

The extension does not run in a workspace that you do not trust, because a review runs git and the tools of the language in the repo.

## License

MIT. `dist/engines/callmap-ts/dist/THIRD-PARTY-NOTICES.txt` gives the license of each third-party package in the map.
