#!/usr/bin/env node
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { Page } from 'playwright-core';
import { startBrowser, stopBrowser } from './browser-process.ts';
import { buildCallmapGo, runCli, writeOpeners } from './callmap-cli.ts';
import { examine, hasOwnPackages } from './doctor.ts';
import {
  addToTranscript,
  CHECKOUT,
  evidenceFileOf,
  runFolderOf,
  sourceVersion,
  stateOf,
  writeState,
} from './run-folder.ts';
import type { RunFolder, RunState } from './run-folder.ts';
import type { Target } from './target.ts';

const USAGE = `usage: control-callmap.ts <command> --run <name>
  launch [--fixture <fixture>] [--go]
  doctor
  repo --fixture <fixture> --as <name>
  cli [--distribution ts|go] [--cwd <folder>] --evidence <name> -- <arguments of the CLI>
  open <page.html>
  click (--role <role> --name <name> | --box <id> | --line <from> <to>)
  fill --role <role> --name <name> --value <text>
  press <key> [--role <role> --name <name> | --box <id>]
  state
  snapshot --evidence <name>
  screenshot --evidence <name>
  cleanup`;

const MAIN_REPO = 'shop';

const OPTIONS = {
  run: { type: 'string' },
  fixture: { type: 'string' },
  go: { type: 'boolean' },
  as: { type: 'string' },
  distribution: { type: 'string' },
  cwd: { type: 'string' },
  evidence: { type: 'string' },
  role: { type: 'string' },
  name: { type: 'string' },
  box: { type: 'string' },
  line: { type: 'string' },
  value: { type: 'string' },
} as const;

type Options = ReturnType<typeof parseArgs<{ options: typeof OPTIONS }>>['values'];

interface Invocation {
  readonly run: RunFolder;
  readonly options: Options;
  readonly operands: readonly string[];
  readonly cliArguments: readonly string[];
}

interface Outcome {
  readonly text: string;
  readonly exitCode: number;
}

interface Command {
  readonly options: readonly (keyof Options)[];
  readonly mostOperands: number;
  readonly keepsTranscript: boolean;
  readonly act: (invocation: Invocation) => Promise<Outcome>;
}

const done = (text: string): Outcome => ({ text, exitCode: 0 });

const required = (value: string | undefined, name: string): string => {
  if (value === undefined) throw new Error(`${name} is missing\n${USAGE}`);
  return value;
};

const targetOf = ({ role, name, box, line }: Options, lineEnd: string | undefined): Target => {
  if ([role ?? name, box, line].filter((value) => value !== undefined).length !== 1)
    throw new Error(`name one target\n${USAGE}`);
  if (box !== undefined) return { kind: 'box', id: box };
  if (line !== undefined)
    return { kind: 'line', from: line, to: required(lineEnd, 'the end of --line') };
  return { kind: 'role', role: required(role, '--role'), name: required(name, '--name') };
};

const urlOf = (page: string): string => pathToFileURL(realpathSync(page)).href;

const withMadePage = (state: RunState, page: string, source: string): RunState => ({
  ...state,
  sourceByPage: { ...state.sourceByPage, [urlOf(page)]: source },
});

const describedPage = async (page: Page, errors: readonly string[]): Promise<string> => {
  const { settled } = await import('./reader-page.ts');
  const { pageStateOf } = await import('./page-state.ts');
  await settled(page);
  const state = await pageStateOf(page);
  return errors.length === 0 ? state : `${state}\npage errors: ${errors.join(' | ')}`;
};

const onPage = async (run: RunFolder, act: (page: Page) => Promise<unknown>): Promise<Outcome> => {
  const { withPage } = await import('./reader-page.ts');
  return withPage(stateOf(run), async (page, errors) => {
    await act(page);
    return done(await describedPage(page, errors));
  });
};

const showPage = async (run: RunFolder, path: string): Promise<Outcome> => {
  const url = urlOf(path);
  const outcome = await onPage(run, (page) => page.goto(url));
  writeState(run, { ...stateOf(run), openPage: url });
  return outcome;
};

const launch = async ({ run, options }: Invocation): Promise<Outcome> => {
  for (const folder of [run.root, run.evidence])
    if (existsSync(folder))
      throw new Error(`${folder} exists. Choose another run name, or clean up the run first.`);
  mkdirSync(dirname(run.root), { recursive: true });
  mkdirSync(run.root);
  let state: RunState = {
    checkout: CHECKOUT,
    repo: join(run.repos, MAIN_REPO),
    browser: undefined,
    openPage: undefined,
    sourceByPage: {},
  };
  const keep = (next: RunState): void => {
    state = next;
    writeState(run, state);
  };
  keep(state);
  try {
    const { makeRepo } = await import('./fixture-repos.ts');
    const { chromiumExecutable } =
      await import('../../../../packages/reader-page/test-browser/chromium.ts');
    const { sizeWindow, withPage } = await import('./reader-page.ts');
    mkdirSync(run.temp);
    writeOpeners(run);
    if (options.go === true) buildCallmapGo(run);
    makeRepo(run, options.fixture ?? 'typescript/review', MAIN_REPO);
    const page = join(run.pages, 'review.html');
    const source = sourceVersion();
    const review = await runCli(run, 'ts', state.repo, ['review', '--no-open', '--out', page]);
    if (review.exitCode !== 0) throw new Error(`${review.command} failed:\n${review.stderr}`);
    keep(withMadePage(state, page, source));
    const port = await startBrowser(run, chromiumExecutable(), (pid) => {
      keep({ ...state, browser: { pid, port: undefined } });
    });
    keep({ ...state, browser: { pid: state.browser?.pid ?? 0, port } });
    await withPage(state, sizeWindow);
    const shown = await showPage(run, page);
    return done(
      [
        shown.text,
        `repo: ${state.repo}`,
        `evidence: ${run.evidence}`,
        `ready: run '${run.name}' shows the reader page of ${source}`,
      ].join('\n'),
    );
  } catch (error) {
    if (state.browser !== undefined) await stopBrowser(run, state.browser.pid);
    rmSync(run.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    throw error;
  }
};

const doctor = async ({ run }: Invocation): Promise<Outcome> => {
  const findings = await examine(run);
  return {
    text: findings.map(({ level, text }) => `${level.padEnd(4)} ${text}`).join('\n'),
    exitCode: findings.some(({ level }) => level === 'FAIL') ? 1 : 0,
  };
};

const repo = async ({ run, options }: Invocation): Promise<Outcome> => {
  stateOf(run);
  const { makeRepo } = await import('./fixture-repos.ts');
  return done(makeRepo(run, required(options.fixture, '--fixture'), required(options.as, '--as')));
};

const cli = async ({ run, options, cliArguments }: Invocation): Promise<Outcome> => {
  const state = stateOf(run);
  const file = evidenceFileOf(run, required(options.evidence, '--evidence'), '.cli.txt');
  const cwd = resolve(options.cwd ?? state.repo);
  const source = sourceVersion();
  const finished = await runCli(run, options.distribution ?? 'ts', cwd, cliArguments);
  const text = [
    `command: ${finished.command}`,
    `folder: ${cwd}`,
    `source: ${source}`,
    `exit code: ${String(finished.exitCode)}`,
    `stdout:\n${finished.stdout.trimEnd()}`,
    `stderr:\n${finished.stderr.trimEnd()}`,
    `opened:\n${finished.opened.trimEnd()}`,
  ].join('\n');
  writeFileSync(file, `${text}\n`);
  if (finished.exitCode === 0) writeState(run, withMadePage(state, finished.stdout.trim(), source));
  return { text, exitCode: finished.exitCode };
};

const click = async ({ run, options, operands }: Invocation): Promise<Outcome> => {
  const { clickTarget } = await import('./target.ts');
  return onPage(run, (page) => clickTarget(page, targetOf(options, operands[0])));
};

const fill = async ({ run, options }: Invocation): Promise<Outcome> => {
  const { oneMatchOf } = await import('./target.ts');
  const value = required(options.value, '--value');
  return onPage(run, async (page) => {
    await (await oneMatchOf(page, targetOf(options, undefined))).fill(value);
  });
};

const press = async ({ run, options, operands }: Invocation): Promise<Outcome> => {
  const { oneMatchOf } = await import('./target.ts');
  const key = required(operands[0], 'the key');
  const hasTarget = [options.role, options.name, options.box].some((part) => part !== undefined);
  return onPage(run, async (page) => {
    if (hasTarget) await (await oneMatchOf(page, targetOf(options, undefined))).focus();
    await page.keyboard.press(key);
  });
};

const snapshot = async ({ run, options }: Invocation): Promise<Outcome> => {
  const file = evidenceFileOf(run, required(options.evidence, '--evidence'), '.aria.txt');
  const outcome = await onPage(run, async (page) => {
    writeFileSync(file, `${page.url()}\n${await page.locator('body').ariaSnapshot()}\n`);
  });
  return done(`${outcome.text}\nsnapshot: ${file}`);
};

const screenshot = async ({ run, options }: Invocation): Promise<Outcome> => {
  const file = evidenceFileOf(run, required(options.evidence, '--evidence'), '.png');
  const outcome = await onPage(run, (page) =>
    page.screenshot({ path: file, animations: 'disabled' }),
  );
  return done(`${outcome.text}\nscreenshot: ${file}`);
};

const cleanup = async ({ run }: Invocation): Promise<Outcome> => {
  const lines: string[] = [];
  if (existsSync(run.root)) {
    const browser = existsSync(run.stateFile) ? stateOf(run).browser : undefined;
    if (browser !== undefined) lines.push(await stopBrowser(run, browser.pid));
    rmSync(run.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    lines.push(`removed ${run.root}`);
  } else {
    lines.push(`${run.root} is gone already`);
  }
  lines.push(
    existsSync(run.evidence)
      ? `the evidence stays in ${run.evidence}`
      : 'this run kept no evidence',
  );
  return done(lines.join('\n'));
};

const COMMANDS: Readonly<Record<string, Command>> = {
  launch: { options: ['fixture', 'go'], mostOperands: 0, keepsTranscript: true, act: launch },
  doctor: { options: [], mostOperands: 0, keepsTranscript: false, act: doctor },
  repo: { options: ['fixture', 'as'], mostOperands: 0, keepsTranscript: true, act: repo },
  cli: {
    options: ['distribution', 'cwd', 'evidence'],
    mostOperands: 0,
    keepsTranscript: true,
    act: cli,
  },
  open: {
    options: [],
    mostOperands: 1,
    keepsTranscript: true,
    act: ({ run, operands }) => showPage(run, required(operands[0], 'the page')),
  },
  click: {
    options: ['role', 'name', 'box', 'line'],
    mostOperands: 1,
    keepsTranscript: true,
    act: click,
  },
  fill: { options: ['role', 'name', 'value'], mostOperands: 0, keepsTranscript: true, act: fill },
  press: { options: ['role', 'name', 'box'], mostOperands: 1, keepsTranscript: true, act: press },
  state: {
    options: [],
    mostOperands: 0,
    keepsTranscript: true,
    act: ({ run }) => onPage(run, () => Promise.resolve()),
  },
  snapshot: { options: ['evidence'], mostOperands: 0, keepsTranscript: true, act: snapshot },
  screenshot: { options: ['evidence'], mostOperands: 0, keepsTranscript: true, act: screenshot },
  cleanup: { options: [], mostOperands: 0, keepsTranscript: false, act: cleanup },
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const main = async (): Promise<number> => {
  const [name = '', ...rest] = process.argv.slice(2);
  const command = COMMANDS[name];
  if (command === undefined) throw new Error(USAGE);
  const separator = rest.indexOf('--');
  const own = separator === -1 ? rest : rest.slice(0, separator);
  const cliArguments = separator === -1 ? [] : rest.slice(separator + 1);
  const { values, positionals } = parseArgs({
    args: own,
    options: OPTIONS,
    allowPositionals: true,
  });
  const strange = (Object.keys(values) as (keyof Options)[]).filter(
    (option) => option !== 'run' && !command.options.includes(option),
  );
  if (strange.length > 0)
    throw new Error(`${name} takes no --${strange.join(', no --')}\n${USAGE}`);
  if (positionals.length > command.mostOperands || (separator !== -1 && name !== 'cli'))
    throw new Error(`${name} has too many arguments\n${USAGE}`);
  if (!['doctor', 'cleanup'].includes(name) && !hasOwnPackages())
    throw new Error(`${CHECKOUT} holds no packages of its own. Run "npm ci" there.`);

  const run = runFolderOf(required(values.run, '--run'));
  const act = async (): Promise<Outcome> => {
    try {
      return await command.act({ run, options: values, operands: positionals, cliArguments });
    } catch (error) {
      return { text: `error: ${messageOf(error)}`, exitCode: 2 };
    }
  };
  const outcome = await act();
  if (command.keepsTranscript && existsSync(run.stateFile))
    addToTranscript(run, process.argv.slice(2).join(' '), outcome.text);
  (outcome.exitCode === 0 ? process.stdout : process.stderr).write(`${outcome.text}\n`);
  return outcome.exitCode;
};

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`${messageOf(error)}\n`);
  process.exitCode = 2;
}
