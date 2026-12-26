import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { isBrowserOf } from './browser-process.ts';
import { GO_MODULE } from './callmap-cli.ts';
import { CHECKOUT, sourceVersion, stateOf } from './run-folder.ts';
import type { RunFolder, RunState } from './run-folder.ts';

const LEAST_NODE = [22, 18] as const;
const SETTLE_TIMEOUT = 3_000;

type Level = 'ok' | 'warn' | 'FAIL';

interface Finding {
  readonly level: Level;
  readonly text: string;
}

const ok = (text: string): Finding => ({ level: 'ok', text });
const fail = (text: string): Finding => ({ level: 'FAIL', text });

const nodeVersion = (): Finding => {
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  const [leastMajor, leastMinor] = LEAST_NODE;
  const text = `Node ${process.versions.node}, at least ${LEAST_NODE.join('.')} is necessary`;
  return major > leastMajor || (major === leastMajor && minor >= leastMinor)
    ? ok(text)
    : fail(text);
};

const ownPackages = (): Finding => {
  const packages = ['playwright-core', '@callmap/reader-page'];
  const strange = packages.filter((name) => {
    const path = join(CHECKOUT, 'node_modules', name);
    return !existsSync(path) || !realpathSync(path).startsWith(`${realpathSync(CHECKOUT)}${sep}`);
  });
  return strange.length === 0
    ? ok(`the packages come from ${CHECKOUT}`)
    : fail(`${CHECKOUT} does not hold ${strange.join(' and ')}. Run "npm ci" there.`);
};

export const hasOwnPackages = (): boolean => ownPackages().level === 'ok';

const browserProcess = (run: RunFolder, { browser }: RunState): Finding => {
  if (browser === undefined) return fail('the launch recorded no browser');
  return isBrowserOf(run, browser.pid)
    ? ok(`the browser of this run is process ${String(browser.pid)}`)
    : fail(`process ${String(browser.pid)} is not the browser of this run`);
};

const debuggingPort = async ({ browser }: RunState): Promise<Finding> => {
  const address = `http://127.0.0.1:${String(browser?.port)}/json/version`;
  try {
    const answer = (await (await fetch(address)).json()) as Readonly<Record<string, string>>;
    return ok(`${address} answers as ${answer['Browser'] ?? 'an unknown browser'}`);
  } catch (error) {
    return fail(`${address} does not answer: ${String(error)}`);
  }
};

const openPage = async (state: RunState): Promise<Finding> => {
  const { settled, withPage } = await import('./reader-page.ts');
  try {
    return await withPage(state, async (page) => {
      if (state.openPage === undefined || page.url() !== state.openPage)
        return fail(
          `the browser shows ${page.url()}, not ${state.openPage ?? 'a page of this run'}`,
        );
      await settled(page, SETTLE_TIMEOUT);
      return ok(`the browser shows ${page.url()}, and the page has settled`);
    });
  } catch (error) {
    return fail(
      `the page does not answer: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
};

const pageSource = ({ openPage: shown, sourceByPage }: RunState): Finding => {
  const recorded = shown === undefined ? undefined : sourceByPage[shown];
  const current = sourceVersion();
  if (recorded === undefined) return fail('no command of this run made the page');
  return recorded === current
    ? ok(`the page comes from the current source, ${current}`)
    : fail(`the page comes from ${recorded}, but the source is now ${current}. Make a new page.`);
};

const goPageTemplate = async (): Promise<Finding> => {
  const { pageTemplate } = await import('../../../../packages/reader-page/build/index.ts');
  const committed = readFileSync(join(GO_MODULE, 'page-template.html'), 'utf8');
  return (await pageTemplate()) === committed
    ? ok('callmap-go holds the current page template')
    : {
        level: 'warn',
        text: 'callmap-go holds an older page template. Prove a page change with callmap-ts.',
      };
};

const runFindings = async (run: RunFolder): Promise<readonly Finding[]> => {
  let state: RunState;
  try {
    state = stateOf(run);
  } catch (error) {
    return [fail(error instanceof Error ? error.message : String(error))];
  }
  return [
    browserProcess(run, state),
    await debuggingPort(state),
    await openPage(state),
    pageSource(state),
  ];
};

export const examine = async (run: RunFolder): Promise<readonly Finding[]> => {
  const install = [nodeVersion(), ownPackages()];
  if (install.some(({ level }) => level === 'FAIL')) return install;
  return [...install, ...(await runFindings(run)), await goPageTemplate()];
};
