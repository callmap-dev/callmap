import { join } from 'node:path';
import { EngineProblem } from './engine-problem.ts';
import type { Guard } from './guard.ts';
import { packageManifest, readManifest } from './installed-packages.ts';
import { readJestSetup } from './jest-setup.ts';
import type { TestTool, TestToolRequest } from './test-tool.ts';
import { readVitestSetup } from './vitest-setup.ts';

/** The packages of a workspace can hold Jest and Vitest, and then the manifest of the package tells which one it uses. */
const prefersVitest = ({ folder, testConfig }: TestToolRequest): boolean => {
  const { dependencies, devDependencies, scripts } = readManifest(join(folder, 'package.json'));
  const names = Object.keys({ ...dependencies, ...devDependencies });
  const namesJest = names.includes('jest');
  if (names.includes('vitest') !== namesJest) return !namesJest;
  return [scripts?.['test'], testConfig].some((text) => text?.includes('vitest'));
};

export const readTestTool = (
  request: TestToolRequest,
  guard: Guard,
  note: (text: string) => void,
): Promise<TestTool> => {
  const { folder } = request;
  const jest = packageManifest(folder, 'jest');
  const vitest = packageManifest(folder, 'vitest');
  if (vitest !== undefined && (jest === undefined || prefersVitest(request)))
    return readVitestSetup(vitest, request, guard, note);
  if (jest !== undefined) return readJestSetup(jest, request, guard, note);
  throw new EngineProblem(
    `There is no Jest or Vitest in ${folder}. Install the packages of the repo, or name the folder that holds the tests.`,
  );
};
