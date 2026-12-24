import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { format } from 'prettier';
import ts from 'typescript';
import type { GraphDocument } from '@callmap/graph-document';
import { compilerOptionsOfFiles } from '../extractor/config.ts';
import { compilerHostOf } from '../extractor/host.ts';
import { unresolvedImports } from '../extractor/missing-packages.ts';
import { exposedOf, spanKey } from './named.ts';
import { samplerOf } from './samples.ts';
import type { Param } from './samples.ts';
import { testRunnerOf } from './tests.ts';
import type { TestScenario } from './tests.ts';
import type { Change, Step } from './tracer.ts';

const here = dirname(fileURLToPath(import.meta.url));
const distribution = dirname(here);
const { positionals, values: flags } = parseArgs({
  allowPositionals: true,
  options: {
    scope: { type: 'string', multiple: true, default: [] },
    base: { type: 'string' },
    port: { type: 'string', default: '4173' },
    record: { type: 'string' },
    report: { type: 'boolean', default: false },
  },
});
const repo = resolve(positionals[0] ?? '.');
const scope = ['!**/*.tsx', '!**/*.jsx', ...flags.scope];
const scopeFlags = scope.flatMap((glob) => ['--scope', glob]);
const work = mkdtempSync(join(tmpdir(), 'callmap-play-'));

const node = (args: readonly string[]): string => {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (status !== 0) throw new Error(stderr);
  return stdout;
};

export interface Playable {
  readonly id: string;
  readonly name: string;
  readonly file: string;
  readonly firstLine: number;
  readonly source: string;
  readonly params: readonly Param[];
  readonly returns: string;
  readonly runnable: boolean;
  readonly recorded: readonly (readonly string[])[];
}

console.log('Reading the repo...');
const graph = JSON.parse(node([`${distribution}/extractor/cli.ts`, repo, ...scopeFlags])) as GraphDocument;
const idsByFile: Record<string, Record<string, string>> = {};
for (const { id, file, firstLine, lastLine, name } of graph.functions)
  (idsByFile[file] ??= {})[spanKey(firstLine, lastLine, name.split('.').at(-1) ?? '')] = id;
const idsPath = join(work, 'ids.json');
writeFileSync(idsPath, JSON.stringify(idsByFile));
const childEnv = { ...process.env, PLAYGROUND_REPO: repo, PLAYGROUND_IDS: idsPath };

const recorded: Record<string, string[][]> = {};
if (flags.record !== undefined) {
  console.log(`Recording: ${flags.record}`);
  const folder = mkdtempSync(join(work, 'record-'));
  const { status } = spawnSync(flags.record, {
    cwd: repo, shell: true, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...childEnv, PLAYGROUND_RECORD: folder, NODE_OPTIONS: `--import ${join(here, 'hook.ts')}` },
  });
  for (const file of readdirSync(folder))
    for (const [id, all] of Object.entries(JSON.parse(readFileSync(join(folder, file), 'utf8')) as Record<string, string[][]>))
      (recorded[id] ??= []).push(...all);
  console.log(`The command ended with status ${status}. It recorded ${Object.keys(recorded).length} functions.`);
}

const roots = graph.files.map((file) => join(repo, file));
const compilerOptions = compilerOptionsOfFiles(repo, undefined, roots);
const program = ts.createProgram({
  rootNames: roots,
  options: { ...compilerOptions.program, allowJs: true, noEmit: true, strict: true },
  host: compilerHostOf(repo, compilerOptions, unresolvedImports()),
});
const checker = program.getTypeChecker();
const sampler = samplerOf(checker, repo);
const playables: Playable[] = [];
interface DirectScenario {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  readonly start: string;
  readonly args: readonly string[];
}
const entries: DirectScenario[] = [];
const ENTRY_GROUPS: Record<string, string> = {
  Get: 'Routes', Post: 'Routes', Put: 'Routes', Patch: 'Routes', Delete: 'Routes', All: 'Routes',
  Cron: 'Schedules', Interval: 'Schedules', OnEvent: 'Events', EventPattern: 'Events', MessagePattern: 'Events', SubscribeMessage: 'Events', Process: 'Jobs',
};
const decoratorsOf = (node: ts.Node): readonly { readonly name: string; readonly text: string }[] =>
  (ts.canHaveDecorators(node) ? ts.getDecorators(node) ?? [] : []).flatMap(({ expression }) =>
    ts.isCallExpression(expression)
      ? [{ name: expression.expression.getText(), text: expression.arguments[0] === undefined ? '' : ts.isStringLiteralLike(expression.arguments[0]) ? expression.arguments[0].text : expression.arguments[0].getText() }]
      : []);
for (const file of graph.files) {
  const source = program.getSourceFile(join(repo, file));
  if (source === undefined) continue;
  const exposed = new Map(exposedOf(source).map((entry) => [entry.key, entry]));
  const lines = source.text.split('\n');
  for (const { id, name, firstLine, lastLine } of graph.functions.filter((f) => f.file === file)) {
    const entry = exposed.get(spanKey(firstLine, lastLine, name.split('.').at(-1) ?? ''));
    const callable = entry?.callable;
    const signature = callable && checker.getSignatureFromDeclaration(callable);
    const params = callable === undefined ? [] : [...(entry?.owner ? [sampler.instanceOf(entry.owner, [callable])] : []), ...sampler.paramsOf(callable)];
    const owner = entry?.owner;
    const found = callable === undefined || owner === undefined ? undefined : decoratorsOf(callable).find((d) => ENTRY_GROUPS[d.name] !== undefined);
    if (found !== undefined && owner !== undefined && callable !== undefined) {
      const group = ENTRY_GROUPS[found.name] ?? '';
      const prefix = decoratorsOf(owner).find((d) => d.name === 'Controller')?.text ?? '';
      const route = `/${[prefix, found.text].map((part) => part.replace(/^\/|\/$/g, '')).filter((part) => part !== '').join('/')}`;
      const title = group === 'Routes' ? `${found.name.toUpperCase()} ${route}` : `${found.text} in ${name}`;
      entries.push({ id: `entry:${id}:${found.text}`, group, name: title, start: id, args: [sampler.instanceOf(owner, [callable], []).sample, ...params.slice(1).map(({ sample }) => sample)] });
    }
    const replayable = (values: readonly string[]): readonly string[] =>
      params[0]?.name === 'this' && values[0]?.includes('stub(') ? [params[0].sample, ...values.slice(1)] : values;
    playables.push({
      id, name, file, firstLine,
      source: lines.slice(firstLine - 1, lastLine).join('\n'),
      params,
      returns: signature ? checker.typeToString(signature.getReturnType()).slice(0, 160) : '',
      runnable: callable !== undefined,
      recorded: (recorded[id] ?? []).map(replayable),
    });
  }
}
const laidOut = async (text: string): Promise<string> => {
  if (text.length < 70) return text;
  const formatted = await format(`x = ${text}`, { parser: 'typescript', printWidth: 64, singleQuote: true }).catch(() => undefined);
  return formatted?.replace(/^x =\s+/, '').replace(/;\s*$/, '') ?? text;
};
if (!flags.report)
  for (const [at, playable] of playables.entries())
    playables[at] = { ...playable, params: await Promise.all(playable.params.map(async (param) => ({ ...param, sample: await laidOut(param.sample) }))) };
if (entries.length === 0) {
  const called = new Set(graph.calls.filter((c) => c.caller !== c.callee).map(({ callee }) => callee));
  const calleesOf = Map.groupBy(graph.calls, ({ caller }) => caller);
  const reach = (id: string): number => {
    const seen = new Set([id]);
    for (const one of seen) for (const { callee } of calleesOf.get(one) ?? []) seen.add(callee);
    return seen.size;
  };
  for (const { playable } of playables.filter((p) => p.runnable && !called.has(p.id) && calleesOf.has(p.id)).map((playable) => ({ playable, size: reach(playable.id) })).sort((a, b) => b.size - a.size).slice(0, 40))
    entries.push({ id: `entry:${playable.id}`, group: 'Entry points', name: playable.name, start: playable.id, args: playable.recorded[0] ?? playable.params.map(({ sample }) => sample) });
}
if (!flags.report) for (const [at, one] of entries.entries()) entries[at] = { ...one, args: await Promise.all(one.args.map(laidOut)) };
const playableOf = new Map(playables.map((entry) => [entry.id, entry]));

const TIMEOUT = 10_000;
const works = (command: string, args: readonly string[]): boolean => spawnSync(command, args).status === 0;
const readOnlyDisk = (writable: readonly string[]): readonly string[] => [
  '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--tmpfs', '/run',
  '--ro-bind', here, here, '--ro-bind', work, work, '--ro-bind', repo, repo, ...writable.flatMap((path) => ['--bind', path, path]),
  '--unshare-net', '--unshare-pid', '--die-with-parent',
];
const nodeGuards = ['--permission', '--allow-fs-read=*'];
const hasReadOnlyDisk = works('bwrap', [...readOnlyDisk([]), 'true']);
const sandbox: readonly string[] = hasReadOnlyDisk
  ? ['bwrap', ...readOnlyDisk([]), process.execPath]
  : works('unshare', ['-rn', 'true'])
    ? ['unshare', '-rn', process.execPath, ...nodeGuards]
    : [process.execPath, ...nodeGuards];
if (sandbox[0] === process.execPath) console.log('WARNING: this system cannot cut the network, so a run can reach it.');
const packageFolderOf = (folder: string): string => (folder === repo || existsSync(join(folder, 'package.json')) ? folder : packageFolderOf(dirname(folder)));
const run = (id: string, args: readonly string[], allowEffects: boolean, changes: readonly Change[] = []): Promise<Record<string, unknown>> => {
  const target = playableOf.get(id);
  if (target?.runnable !== true) return Promise.resolve({ outcome: 'bad-input', value: `${id} cannot run alone.` });
  return new Promise((done) => {
    const [program = '', ...before] = allowEffects ? [process.execPath] : sandbox;
    const child = spawn(
      program,
      [...before, '--no-warnings', '--enable-source-maps', '--import', join(here, 'hook.ts'), join(here, 'runner.ts')],
      { cwd: packageFolderOf(dirname(join(repo, target.file))), env: childEnv, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
    );
    let logs = '';
    let result: Record<string, unknown> | undefined;
    const collect = (chunk: Buffer): void => { if (logs.length < 20_000) logs += chunk.toString(); };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);
    const timer = setTimeout(() => {
      result = { outcome: 'timed-out', value: `The run did not end in ${TIMEOUT / 1000} seconds.` };
      child.kill('SIGKILL');
    }, TIMEOUT);
    child.on('message', (message) => {
      if (message === 'ready') child.send({ file: join(repo, target.file), id, args, hasRest: target.params.at(-1)?.name.startsWith('...') === true, changes });
      else result = message as Record<string, unknown>;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ ...(result ?? { outcome: 'exited', value: `The process exited with code ${code} before the function returned.` }), logs });
    });
  });
};

if (flags.report) {
  const direct = playables.filter(({ runnable }) => runnable);
  const filled = direct.filter(({ params }) => params.every(({ fillable }) => fillable));
  console.log(JSON.stringify({ functions: playables.length, runnableAlone: direct.length, sampleFillsEveryInput: filled.length, recorded: playables.filter((p) => p.recorded.length > 0).length, runnableWithSampleOrRecording: direct.filter((p) => p.recorded.length > 0 || p.params.every(({ fillable }) => fillable)).length }));
  const tally = async (label: string, list: readonly Playable[], argsOf: (p: Playable) => readonly string[]): Promise<void> => {
    const outcomes: Record<string, string[]> = {};
    const every = Number(process.env['REPORT_EVERY'] ?? 1);
    const queue = list.filter((_, at) => at % every === 0);
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const { outcome, value } = await run(next.id, argsOf(next), false);
        const why = String(value).split('\n').find((line) => line.trim() !== '')?.slice(0, 130) ?? '';
        (outcomes[String(outcome)] ??= []).push(`${next.id}  ${why}`);
      }
    }));
    if (label.startsWith('recorded') && list[0]) console.log(list[0].id, list[0].recorded[0]);
    console.log(label, 'instance methods:', list.filter((p) => p.params[0]?.name === 'this').length, Object.fromEntries(Object.entries(outcomes).map(([k, ids]) => [k, ids.length])));
    for (const kind of ['failed-to-load', 'bad-input', 'exited', 'timed-out', 'threw']) if (outcomes[kind]) console.log(' ', kind, outcomes[kind]?.slice(0, 9));
  };
  if (process.env['REPORT_RUNS'] === '1') {
    await tally('sample inputs:', filled, (p) => p.params.map(({ sample }) => sample));
    await tally('recorded inputs:', direct.filter((p) => p.recorded.length > 0), (p) => p.recorded[0] ?? []);
  }
  process.exit(0);
}

console.log('Writing the Callmap page...');
const mapPath = join(work, 'map.html');
node([`${distribution}/src/cli.ts`, 'review', repo, '--no-open', '--out', mapPath, ...scopeFlags, ...(flags.base ? ['--base', flags.base] : [])]);

process.env['PLAYGROUND_REPO'] = repo;
const testRunner = hasReadOnlyDisk
  ? testRunnerOf({ repo, work, env: childEnv, sandboxOf: (writable) => ['bwrap', ...readOnlyDisk(writable), process.execPath] })
  : undefined;
let tests: readonly TestScenario[] = [];
let testState = testRunner?.hasTests === true ? 'running' : 'none';
let testProblems: readonly string[] = [];

type Base = { readonly kind: 'test'; readonly id: string } | { readonly kind: 'direct'; readonly start: string; readonly args: readonly string[] };
interface Saved {
  readonly id: string;
  readonly name: string;
  readonly base: Base;
  readonly changes: readonly Change[];
}
const savedPath = join(here, `saved-${basename(repo)}.json`);
let saved: readonly Saved[] = existsSync(savedPath) ? (JSON.parse(readFileSync(savedPath, 'utf8')) as Saved[]) : [];
const keep = (next: readonly Saved[]): void => {
  saved = next;
  writeFileSync(savedPath, JSON.stringify(saved, null, 2));
};
const sizeOf = (steps: readonly Step[]): number => steps.reduce((total, step) => total + 1 + sizeOf(step.steps), 0);
const listed = () => ({
  repo: basename(repo),
  root: repo,
  testState,
  testProblems,
  scenarios: [
    ...saved.map(({ id, name, base, changes }) => ({ id, name, group: 'Saved', kind: 'saved', base, changes })),
    ...entries.map(({ id, name, group, start, args }) => ({ id, name, group, kind: 'direct', base: { kind: 'direct', start, args }, changes: [] })),
    ...tests.map(({ id, name, file, passed, roots }) => ({ id, name, group: file, kind: 'test', base: { kind: 'test', id }, changes: [], passed, size: sizeOf(roots) })),
  ],
});
const play = async (base: Base, changes: readonly Change[]): Promise<object> => {
  if (base.kind === 'direct') {
    const { root, ...rest } = await run(base.start, base.args, false, changes);
    return { ...rest, roots: root ? [root] : [] };
  }
  const known = tests.find(({ id }) => id === base.id);
  const answer = changes.length === 0 && known !== undefined ? known : await testRunner?.one(base.id, changes);
  if (answer === undefined || typeof answer === 'string') return { outcome: 'failed-to-load', value: answer ?? 'This repo has no tests that the playground can run.', roots: [], logs: '' };
  return { outcome: answer.passed === false ? 'test-failed' : 'test-passed', value: answer.failure, roots: answer.roots, dropped: answer.dropped, logs: '' };
};

const token = randomBytes(18).toString('hex');
let port = Number(flags.port);
let origin = `http://127.0.0.1:${port}`;
const asset = (name: string): string => readFileSync(join(here, name), 'utf8');
const head = '<link rel="stylesheet" href="/panel.css"><script src="/panel.js" defer></script>';
const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', origin);
  const send = (status: number, type: string, body: string): void => { response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(body); };
  if (request.headers.host !== `127.0.0.1:${port}`) return send(403, 'text/plain', 'wrong host');
  if (url.searchParams.get('token') === token) {
    response.writeHead(302, { 'set-cookie': `play=${token}; HttpOnly; SameSite=Strict; Path=/`, location: url.pathname }).end();
    return;
  }
  if (!(request.headers.cookie ?? '').split('; ').includes(`play=${token}`)) return send(403, 'text/plain', 'Open the address that the terminal shows.');
  if (url.pathname === '/') return send(200, 'text/html', readFileSync(mapPath, 'utf8').replace('</head>', () => `${head}</head>`));
  if (url.pathname === '/notebook') return send(200, 'text/html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Callmap notebook</title>${head}</head><body class="notebook"></body></html>`);
  if (url.pathname === '/panel.js') return send(200, 'text/javascript', asset('panel.js'));
  if (url.pathname === '/panel.css') return send(200, 'text/css', asset('panel.css'));
  if (url.pathname === '/api/functions') return send(200, 'application/json', JSON.stringify(playables));
  if (url.pathname === '/scenarios') return send(200, 'text/html', asset('scenarios.html'));
  if (url.pathname === '/scenarios.js') return send(200, 'text/javascript', asset('scenarios.js'));
  if (url.pathname === '/scenarios.css') return send(200, 'text/css', asset('scenarios.css'));
  if (url.pathname === '/api/scenarios') return send(200, 'application/json', JSON.stringify(listed()));
  if (url.pathname === '/api/calls') return send(200, 'application/json', JSON.stringify(graph.calls));
  if (['/api/play', '/api/save', '/api/forget'].includes(url.pathname) && request.method === 'POST' && request.headers.origin === origin) {
    let text = '';
    for await (const chunk of request) text += String(chunk);
    const asked = JSON.parse(text) as { id: string; name: string; base: Base; changes: Change[] };
    if (url.pathname === '/api/play') return send(200, 'application/json', JSON.stringify(await play(asked.base, asked.changes)));
    if (url.pathname === '/api/save') keep([...saved, { id: `saved:${randomBytes(6).toString('hex')}`, name: asked.name, base: asked.base, changes: asked.changes }]);
    else keep(saved.filter(({ id }) => id !== asked.id));
    return send(200, 'application/json', JSON.stringify(listed()));
  }
  if (url.pathname === '/api/run' && request.method === 'POST' && request.headers.origin === origin) {
    let body = '';
    for await (const chunk of request) body += String(chunk);
    const { id, args, allowEffects } = JSON.parse(body) as { id: string; args: string[]; allowEffects: boolean };
    return send(200, 'application/json', JSON.stringify(await run(id, args, allowEffects)));
  }
  return send(404, 'text/plain', 'not found');
});
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.log(`Port ${port} is in use, so I try ${port + 1}.`);
  port += 1;
  origin = `http://127.0.0.1:${port}`;
  server.listen(port, '127.0.0.1');
});
server.on('listening', () => {
  writeFileSync(join(here, 'address.txt'), `${origin}/scenarios?token=${token}`);
  console.log(`Open ${origin}/scenarios?token=${token}`);
  if (testState === 'running')
    void testRunner?.all((found) => { tests = found; }).then((problems) => {
      testProblems = problems;
      testState = 'done';
      console.log(`Recorded ${tests.length} test scenarios.`);
    });
});
server.listen(port, '127.0.0.1');
