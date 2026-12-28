# Callmap for VS Code

Callmap is a call graph reader for an engineer who still reads code. This extension shows the review of a branch in VS Code, for TypeScript, JavaScript and Go. For a repo with Jest or Vitest tests, it also shows what the branch does with real values.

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

VS Code 1.104 or later can run it. A review of TypeScript needs no Node.js on the computer. A review of Go needs `go` 1.26 or later on the `PATH`. "Run the tests" needs `bwrap` 0.11 or later and your `node` on the `PATH`, and the installed packages of the repo.

## Review a branch

1. Open the folder of a git repo, and check out the branch.
2. Click the Callmap icon in the activity bar. The list shows each function that the branch added, removed or changed, below its file.
3. Click a function. The map selects it, and its file opens at its line next to the map.

- "Callmap: Open the review" opens the map. A branch that changed 2 languages has one map for each.
- "Callmap: Refresh the review" reads the branch again. The 2 buttons at the top of the list do the same.
- "Open the file" in the code panel of the map opens the file of the function. A removed function has no file, so only the map shows it.
- An error of a review shows as a message and above the list. The notes of a review are in the output channel "Callmap". The last line of the list opens it.

The extension does not run in a workspace that you do not trust, because a review runs git and the tools of the language in the repo, and "Run the tests" runs the code of the repo.

## See what the branch does

Press "Run the tests" in the view "Scenarios". Callmap runs each Jest or Vitest test on the old code, which is the base of the review, and on the new code, which is on your disk. It never runs a test before you press the button.

- Each test is a scenario. "Something differs" holds the scenarios with another value or another outcome. "Only the calls differ" holds those that call other functions and give the same values. "Runs changed code" holds those that run a changed function and give no difference. "Other" holds the rest.
- Open a scenario to see its steps, one for each call. A step shows its result, and a mark when it differs or when only one version has it. The path to the first difference is open.
- Click a step. The map selects its function, and its file opens at its line. A removed function has no file.
- Click a difference, such as `result.total: 3 → 4`. The diff editor shows the old and the new inputs and result.
- A time, a random id and the order of parallel calls give no mark. When something differs, Callmap runs the test once more on each version and leaves out what does not come again.
- A scenario that Callmap could not compare shows the problem on its row. The notes of the play engine are in the output channel "Callmap: tests".
- The results stay as they are when you edit a file. Run the tests again to get new ones.

The tests run behind a guard. They cannot write to your repo, and they reach only the addresses that you allow. They get only the environment variables that you name.

| Setting                         | What it does                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `callmap.play.packageFolder`    | The folder with the test setup, such as `apps/api`, or `.` for the root. When it is empty, Callmap finds the folder, and asks when there is more than one. |
| `callmap.play.testConfig`       | The Jest or Vitest config, from that folder. When it is empty, the tool finds its own.                                                             |
| `callmap.play.environment`      | The environment variables of the tests. An address of this machine in a value is allowed.                                            |
| `callmap.play.allowedAddresses` | More addresses that the tests can reach, such as `127.0.0.1:6379`. A button on the error and in the list adds one of this machine.                                                                   |
| `callmap.play.runAllTests`      | Runs each test file. When it is off, only the test files that reach a changed file run. |
| `callmap.play.acceptNoGuard`    | Runs the tests with no guard when the system cannot give one. Then the code of the repo can change your files and reach every address. Only your user settings can turn it on. |

## License

MIT. `dist/engines/callmap-ts/dist/THIRD-PARTY-NOTICES.txt` gives the license of each third-party package in the map.
