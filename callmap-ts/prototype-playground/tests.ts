import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Change, Step } from './tracer.ts';

export interface TestScenario {
  readonly id: string;
  readonly file: string;
  readonly name: string;
  readonly passed: boolean | null;
  readonly failure: string;
  readonly roots: readonly Step[];
  readonly dropped: number;
}

interface TestSetup {
  readonly repo: string;
  readonly work: string;
  readonly env: NodeJS.ProcessEnv;
  readonly sandboxOf: (writable: readonly string[]) => readonly string[];
}

const here = dirname(fileURLToPath(import.meta.url));

type JestConfig = Record<string, unknown> & { transform?: Record<string, string | [string, unknown]> };

const jestPackagesOf = (repo: string): readonly string[] =>
  execFileSync('git', ['-C', repo, 'ls-files', 'package.json', '**/package.json'], { encoding: 'utf8' })
    .split('\n')
    .filter((path) => path !== '' && existsSync(join(repo, path)))
    .map((path) => join(repo, path))
    .filter((path) => {
      const { jest } = JSON.parse(readFileSync(path, 'utf8')) as { jest?: { preset?: string } };
      return jest !== undefined && jest.preset === undefined;
    });

const configOf = (packagePath: string): JestConfig => {
  const folder = dirname(packagePath);
  const { jest } = JSON.parse(readFileSync(packagePath, 'utf8')) as { jest: JestConfig };
  const { globalSetup: _setup, globalTeardown: _teardown, collectCoverage: _coverage, reporters: _reporters, ...own } = jest;
  const transform = Object.fromEntries(
    Object.entries(own.transform ?? { '\\.[jt]sx?$': 'babel-jest' }).map(([pattern, value]) => {
      const [original, options] = typeof value === 'string' ? [value, {}] : value;
      const light = original === 'ts-jest' ? { ...(options as object), isolatedModules: true, diagnostics: false } : options;
      return [pattern, [join(here, 'jest-transform.cjs'), { original, options: light, from: packagePath }]];
    }),
  );
  return {
    ...own,
    rootDir: join(folder, String(own['rootDir'] ?? '.')),
    transform,
    testEnvironment: join(here, 'jest-environment.cjs'),
    setupFilesAfterEnv: [join(here, 'jest-setup.ts'), ...((own['setupFilesAfterEnv'] as string[] | undefined) ?? [])],
    watchman: false,
  };
};

const cleared = (text: string): string => text.replace(/\u001b\[[\d;]*m/g, '');

const runJest = (setup: TestSetup, packagePath: string, extra: readonly string[], changes: readonly Change[], onProgress: (found: readonly TestScenario[]) => void, limit: number): Promise<{ readonly found: readonly TestScenario[]; readonly logs: string }> => {
  const { repo, work, env } = setup;
  const cache = join(work, 'jest-cache');
  const out = mkdtempSync(join(work, 'tests-'));
  mkdirSync(cache, { recursive: true });
  const config = join(out, 'config.json');
  const results = join(out, 'results.txt');
  const own = configOf(packagePath);
  writeFileSync(config, JSON.stringify(own));
  const original = (JSON.parse(readFileSync(packagePath, 'utf8')) as { jest: JestConfig }).jest['testEnvironment'] ?? 'node';
  const environment = ['node', 'jsdom'].includes(String(original)) ? `jest-environment-${String(original)}` : String(original);
  const [program = '', ...before] = setup.sandboxOf([out, cache]);
  const collect = (): TestScenario[] => {
    const statuses = new Map<string, { status: string; failureMessages: string[] }>();
    if (existsSync(results)) {
      const { testResults } = JSON.parse(readFileSync(results, 'utf8')) as { testResults: { name: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] };
      for (const { name, assertionResults } of testResults)
        for (const one of assertionResults) statuses.set(`${relative(repo, name)}::${one.fullName}`, one);
    }
    return readdirSync(out)
      .filter((name) => /^\d+-.*\.json$/.test(name))
      .flatMap((name) => {
        try {
          return JSON.parse(readFileSync(join(out, name), 'utf8')) as Omit<TestScenario, 'id' | 'passed' | 'failure'>[];
        } catch {
          return [];
        }
      })
      .map((trace) => {
        const id = `${trace.file}::${trace.name}`;
        const known = statuses.get(id);
        return { ...trace, id, passed: known === undefined ? null : known.status === 'passed', failure: cleared(known?.failureMessages.join('\n') ?? '').slice(0, 4000) };
      });
  };
  return new Promise((done) => {
    const child = spawn(
      program,
      [...before, '--no-warnings', createRequire(packagePath).resolve('jest/bin/jest'), '--config', config, '--json', '--outputFile', results, '--silent', '--cacheDirectory', cache, '--maxWorkers', '6', '--forceExit', ...extra],
      { cwd: dirname(packagePath), env: { ...env, NODE_ENV: 'test', PLAYGROUND_TESTS: out, PLAYGROUND_CHANGES: JSON.stringify(changes), PLAYGROUND_JEST_FROM: packagePath, PLAYGROUND_JEST_ENVIRONMENT: environment }, stdio: ['ignore', 'ignore', 'pipe'] },
    );
    let logs = '';
    child.stderr.on('data', (chunk: Buffer) => { if (logs.length < 60_000) logs += chunk.toString(); });
    const progress = setInterval(() => { onProgress(collect()); }, 1500);
    const timer = setTimeout(() => child.kill('SIGKILL'), limit);
    child.on('close', () => {
      clearInterval(progress);
      clearTimeout(timer);
      const found = collect();
      rmSync(out, { recursive: true });
      done({ found, logs: cleared(logs) });
    });
  });
};

export const testRunnerOf = (setup: TestSetup) => {
  const packages = jestPackagesOf(setup.repo).filter((path) => {
    try {
      createRequire(path).resolve('jest/bin/jest');
      return true;
    } catch {
      return false;
    }
  });
  const packageOf = (file: string): string =>
    [...packages].sort((a, b) => b.length - a.length).find((path) => join(setup.repo, file).startsWith(dirname(path))) ?? '';
  return {
    hasTests: packages.length > 0,
    all: async (onFound: (found: readonly TestScenario[]) => void): Promise<readonly string[]> => {
      const finished: TestScenario[] = [];
      const problems: string[] = [];
      for (const path of packages) {
        const { found, logs } = await runJest(setup, path, [], [], (part) => { onFound([...finished, ...part]); }, 240_000);
        finished.push(...found);
        onFound(finished);
        if (found.length === 0) problems.push(logs.slice(0, 1500));
      }
      return problems;
    },
    one: async (id: string, changes: readonly Change[]): Promise<TestScenario | string> => {
      const at = id.indexOf('::');
      const file = id.slice(0, at);
      const name = id.slice(at + 2);
      const exact = `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
      const { found, logs } = await runJest(setup, packageOf(file), ['--runTestsByPath', join(setup.repo, file), '-t', exact], changes, () => undefined, 60_000);
      return found.find((one) => one.id === id) ?? logs;
    },
  };
};
