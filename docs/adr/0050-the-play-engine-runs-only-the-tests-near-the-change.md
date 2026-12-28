# The play engine runs only the tests near the change

The play engine runs only the test files that reach a changed file through their imports. The first run on a large private repo had 569 test files. Each one needs a database, so they run one after the other, at about 7 seconds for each version. All of them need more than 2 hours, and only 49 reach a changed file.

## Decisions

1. **A test file runs when it reaches a changed file.** The engine follows the imports of the old and the new code. A changed snapshot, and a changed file that an import names and that holds no code, count too. When the setup of the tests reaches a changed file, each test file runs.
2. **A note tells how many test files do not run.** The setting `callmap.play.runAllTests` runs them.
3. **A package of the repo counts when the tests load its source.** An import can find it through `node_modules`. A changed package counts also when another package of the repo names it.
4. **A package that comes from a build does not count, and a note names it.** Git ignores the built files, so both versions of the code load the same ones and nothing can differ. The change shows in the tests of that package. The old code also keeps the new `package.json` of such a package, because the built files need the entries that they were built with.
5. **The run stops when the first 5 test files give no scenario and all have the same problem.** Such a problem is in the setup, such as a database that is not there. The view shows it.
6. **The problem names the addresses that the guard refused.** The error of a test says only that the database does not answer.
7. **A button on that error and a row in the view allow the address and run the tests again.** They have only addresses of this machine, so one click never opens the way to a remote service. The address goes to the settings of the user. When the repo has a list of its own, the address goes there, because VS Code uses that one.

## Considered options

- **Run the near test files first and all others after them.** The run then has no useful end, and the other files run the same code twice.
- **Run 2 test files at the same time with a database.** The private repo makes one database for each test file, and it deletes those whose process ended. Each guard counts its processes from 1, so one run would delete the database of another.
- **Build the packages of the old code.** It gives a real comparison across packages. It needs a build command for each repo, so it is work of its own.

## Consequences

- A test that reads a changed file by its path, with no import, does not run until the user sets `callmap.play.runAllTests`.
- In a repo whose packages load each other from built files, the user runs the tests of each changed package.
