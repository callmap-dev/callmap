import { runToEnd } from './child-processes.ts';
import { EngineProblem, textOfError } from './engine-problem.ts';

/**
 * The Node of the user, and not the one that runs the engine. The engine can run in the Electron of
 * the editor, and the native packages of a repo are built for the Node of the user. A version
 * manager can choose a Node for each folder, so the question goes out from the repo.
 */
export const userNodeIn = async (repo: string): Promise<string> => {
  // The options of the editor, such as its debugger, are not for this process.
  const { ELECTRON_RUN_AS_NODE: _electron, NODE_OPTIONS: _options, ...environment } = process.env;
  const command = {
    program: 'node',
    args: ['-p', 'process.execPath'],
    folder: repo,
    environment,
  };
  const { output, errors, code } = await runToEnd(command).catch((error: unknown) => {
    throw new EngineProblem(
      `The tests run with your own Node, and there is no "node" on the PATH. ${textOfError(error)}`,
    );
  });
  const path = output.trim().split('\n').at(-1) ?? '';
  if (code !== 0 || path === '')
    throw new EngineProblem(`The "node" on the PATH does not run in ${repo}. ${errors.trim()}`);
  return path;
};
