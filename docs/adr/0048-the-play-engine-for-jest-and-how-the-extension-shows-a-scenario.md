# The play engine for Jest, and how the extension shows a scenario

> Superseded in part by ADR-0049. The play engine plays Vitest too. The other decisions stand.

The first play engine runs the Jest tests of a repo on the old code and on the new code. The extension lists the scenarios, puts those where something differs first, and shows each step with its old and its new values. ADR-0045 decided that the play engine exists. This record says how the first one works and what the user sees.

## Decisions

### The play engine

1. **The first play engine plays Jest only.** It lives in `play-ts/`. It uses the Jest that the repo installed, version 27 or later, with the test runner `jest-circus`. For a repo with Vitest, it says that it cannot play the tests.
2. **The old code is the merge base, and the new code is the disk.** It is the base of the review, so the list of changed functions and the scenarios compare the same 2 versions.
3. **The old code comes from an overlay, not from a checkout.** The guard lays the old text of each changed file over the repo. The installed packages stay the same for both versions.
4. **The old code runs the new tests.** Only the same test makes a fair comparison. A new test that imports something that the old code does not have keeps its old text, and a note says so.
5. **The guard is `bwrap` 0.11 or later.** The code gets the disk as read-only, an overlay of the repo that goes away, and a network with nothing in it. Each address that the user allows gets a socket into the guard. With no guard, the engine runs nothing, unless the user accepts the risk with a setting.
6. **The tests run with the Node of the user.** The engine itself runs in the Node of the editor, as `callmap-ts` does. The native packages of a repo are built for the Node of the user, so the tests need the `node` of the `PATH`.
7. **The settings go to the engine on standard input.** A setting can hold a password. Each user of the computer can read the arguments of a process, so no argument holds a setting.
8. **`packages/play` holds the messages, the recording and the comparison.** It is a core package. It names no language and reads no file. The next play engine uses the same messages.

### The comparison

9. **A difference must come again.** A time, a random id and the order of parallel calls differ in each run. When the first 2 recordings differ, the extension plays each version once more. What differs between 2 runs of the old code is noise. What a second run of the new code does not repeat is noise too. A scenario with no difference in its first recordings costs no more run.
10. **A step finds its pair by its function, its inputs and its result.** The count of the calls before it is not enough, because parallel calls end in another order in each run.
11. **The comparison gives one tree.** It holds the steps of both versions in one order. A step has the mark "differs", "only in the new code" or "only in the old code".

### The extension

12. **Code runs only after the user presses "Run the tests".** A review never starts a play engine.
13. **The scenarios are a native tree view below the changed functions.** It has 4 groups: "Something differs", "Only the calls differ", "Runs changed code" and "Other". One new helper function changes the calls of each scenario that reaches it, so a scenario with the same values stands below those with other values. The scenarios come while the other tests run.
14. **A problem is never "no difference".** A scenario whose comparison failed shows the problem on its row, and the line above the list counts these scenarios. A scenario that nobody compared, because the user stopped the tests, shows that too.
15. **A click on a step goes to the map and to the real file.** A click on a difference opens the diff editor of VS Code with the old and the new inputs and result as JSON.
16. **The extension finds a play engine by the distribution of the language.** It does the same for a review engine, so it names no language. A language with no entry has no play engine yet.
17. **A repo cannot turn the guard off.** The setting `callmap.play.acceptNoGuard` has the scope "machine", so VS Code ignores it in the settings of a repo. The other settings belong to a repo, so a repo can also name addresses. The extension runs only in a workspace that the user trusts.
18. **The recordings stay outside the repo.** They are in the folder that VS Code keeps for the workspace.

## Why

- **The old code with the old tests shows the change of the test, not of the code.** A changed test calls the code with other inputs, so each step below it would differ.
- **A mark that is wrong once costs the trust in all marks.** The prototype showed that most first differences in a private repo were times and ids. One more run of each version removes them.
- **More runs for every scenario cost too much.** Most scenarios do not change with a branch. So the extension pays only for those that differ.
- **A checkout of the old code needs its own installed packages.** An overlay needs a copy of the changed files only, and it starts at once.
- **A tree view has the look, the keys and the screen reader support of VS Code.** A page needs all 3 again.

## New dependency

`jest` becomes a dependency for the tests of this repo, with 2 packages of Babel for the TypeScript in the fixture repos. The tests of the play engine run the real Jest. The user never gets it from Callmap.

## Considered options

- **The scenarios in the map.** A test can have hundreds of steps, and the map shows functions, not runs. The click joins the two.
- **The test view of VS Code.** Its API shows if a test passed. It has no place for the steps or for 2 versions of one test.
- **A list of fields to ignore, such as `id` and `createdAt`.** It needs work in each repo, and it hides a real change of such a field.
- **2 runs of each version from the start.** The rule is simpler, but each scenario costs twice.
- **A flag for the guard in the settings of a repo.** An unknown repo could then turn off its own guard.
- **The Node of the editor for the tests.** It is Electron, and a native package of the repo does not load in it.
- **The recordings in the memory of the extension.** A large repo has thousands of them. The extension keeps the steps of a scenario only when something differs, and asks the engine again for the others.

## Consequences

- The user needs `bwrap` 0.11, `node` on the `PATH` and the installed packages of the repo.
- When the branch changes a dependency, the old code runs with the new packages.
- A real change that comes only in some runs shows as no difference.
- A value of the recording has a limit of size. A difference in the part that the recording leaves out does not show.
- After an edit, the results are old until the user runs the tests again. A new run clears them.
- When the play engine stops, the steps of a scenario with no difference are gone, because the engine holds the recordings.
- The `.vsix` holds one copy of `typescript` for `callmap-ts` and the play engine, so both need the same version.
- SQL, HTTP requests, plans, change notes and Go are not in this version.
