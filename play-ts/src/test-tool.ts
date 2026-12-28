/** What the engine runs with Node. */
export interface ToolCommand {
  readonly args: readonly string[];
  /** Files that load in each Node process before its own code. */
  readonly preloads?: readonly string[];
}

/** The commands of one version of the code. */
export interface VersionCommands {
  readonly listTestFiles: ToolCommand;
  /** Gives the full paths, or nothing when the output holds no list. */
  readonly testFilesIn: (output: string) => readonly string[] | undefined;
  /** Runs the test file with this full path, and no other file. */
  readonly runTestFile: (testFile: string) => ToolCommand;
}

/** The program that runs the tests of the repo, with the recorder in it. */
export interface TestTool {
  readonly name: 'Jest' | 'Vitest';
  readonly folder: string;
  /** The module that the runner of the recorder builds on. */
  readonly testRunner: string;
  /** The files of the repo that belong to the setup of the tests, from the root of the repo. */
  readonly setupFiles: ReadonlySet<string>;
  /** The full paths that an import can mean when its name is not a relative path. */
  readonly pathsOf: (name: string) => readonly string[];
  /** Writes what the tool needs in the folder of a version. */
  readonly commandsIn: (folder: string) => VersionCommands;
}

export interface TestToolRequest {
  readonly repo: string;
  readonly folder: string;
  readonly testConfig: string | undefined;
}
