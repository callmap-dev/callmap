# The play engine plays Vitest too

The play engine for TypeScript runs the Vitest tests of a repo, as it runs the Jest tests. The scenarios, the steps, the checks and the guard are the same for both tools. ADR-0048 decided that the first play engine plays Jest only. This record replaces that decision. The others stand.

## Decisions

1. **One play engine plays both tools.** The engine reads one interface, `TestTool`. It gives the commands that list the test files and run one of them, and it tells how an import finds its file. The rest of the engine does not know the tool.
2. **The manifest of the package chooses the tool.** The packages of a workspace can hold both tools. The one that the `package.json` names wins. When it names both, the `test` script or the setting `callmap.play.testConfig` chooses.
3. **It plays Vitest 1.6 to 4.** With a later version it tries, and a note says that nobody tested it. Before 1.6, Vitest does not tell the line of a test.
4. **A small program opens the Vitest of the repo through its Node API.** The program runs in the guard. It changes the config of each project after Vitest read it, so the config of the user stays whole.
5. **The recorder goes into the code before each plugin of Vite.** The program wraps the function of the Vite server that starts the plugins. A plugin in the config does not reach a project with a config file of its own.
6. **The recorder is a test runner that extends the one of Vitest.** Vitest calls the runner before and after each block and each test. It needs no change in the tests. When the config of the repo chooses its own runner, the engine refuses.
7. **Each test file runs in its own process, with the pool `forks`.** The guard of the network loads in each Node process, and a thread shares the one of its process.
8. **Both versions run with the new config.** The config file, the files that it imports and the list of the projects count as test files. The old code with an old config would find other tests.
9. **The tests find the programs on the `PATH` of the user.** A test can start `go` or `docker`, and a version manager puts such a program outside `/usr/bin`. The disk stays read-only. This is for Jest too.

## Considered options

- **The `vitest` command with a config that Callmap writes.** That config must import the one of the user, and each project with its own config file stays without the recorder.
- **A setup file that uses `beforeEach` and `afterEach`.** It does not see the end of the test body, a retry or a hook that failed.
- **All test files in one Vitest process.** It is faster, but one test file that hangs or crashes then stops the others.

## Consequences

- The engine uses parts of Vite and Vitest that can change in a new major version. The tests of this repo run with one version of Vitest only.
- A project that runs in a browser does not play, and a note says so.
- A test file that is in 2 projects plays only in the first one, and a note says so.
- A failed `expect.soft` or `assert` makes the scenario "broken" and not "failed", because the recorder sees only `expect(...)`.
