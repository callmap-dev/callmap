import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo, Server } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ScenariosMessage } from '@callmap/play';
import {
  builtEngine,
  recordingOf,
  scenarioNamed,
  startEngine,
  startMessageFor,
} from './engine-process.ts';
import type { EngineProcess } from './engine-process.ts';
import { playRepo, TOOL_FILES } from './play-repo.ts';
import type { PlayRepo, ToolName } from './play-repo.ts';

const GUARD_TEST = `import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';

const at = (path) => join(__dirname, '..', path);
const answerOf = (host, port) =>
  new Promise((resolve) => {
    const socket = connect({ host, port });
    socket.on('data', (data) => {
      resolve(String(data));
      socket.destroy();
    });
    socket.on('error', ({ code }) => resolve(code));
  });

it('writes to the repo', () => {
  writeFileSync(at('src/written.ts'), 'text');
  writeFileSync(at('src/shop.ts'), 'text');
  expect(readFileSync(at('src/written.ts'), 'utf8')).toBe('text');
});

it('reads the env files', () => {
  expect(readFileSync(at('.env'), 'utf8')).toBe('');
  expect(readFileSync(at('config/.env.test'), 'utf8')).toBe('');
});

it('reads its variables', () => {
  expect(process.env.SHOP).toBe('corner shop');
  expect(process.env.OF_THE_ENGINE).toBeUndefined();
  expect(process.env.ELECTRON_RUN_AS_NODE).toBeUndefined();
});

it('starts a program of the user', () => {
  expect(execFileSync('corner-shop', { encoding: 'utf8' })).toBe('open');
});

it('reaches the address in a variable', async () => {
  expect(await answerOf('localhost', process.env.SERVICE.split(':').at(-1))).toBe('hello');
});

it('reaches the allowed address', async () => {
  expect(await answerOf('127.0.0.1', Number(process.env.ALLOWED_PORT))).toBe('hello');
});

it('does not reach another address of this machine', async () => {
  expect(await answerOf('127.0.0.1', Number(process.env.OTHER_PORT))).toBe('ECONNREFUSED');
});

it('does not reach another machine', async () => {
  expect(await answerOf('shop.example', 443)).toBe('ECONNREFUSED');
  await expect(fetch('https://prices.example/tea')).rejects.toThrow('fetch failed');
});

it('does not reach another machine from a process of its own', () => {
  const code = "require('node:net').connect(25, 'mail.example').on('error', () => {})";
  execFileSync(process.execPath, ['-e', code]);
});

it('does not reach this machine from a program with no guard in it', () => {
  const reach = 'exec 3<>/dev/tcp/127.0.0.1/' + process.env.OTHER_PORT;
  expect(() => execFileSync('bash', ['-c', reach], { stdio: 'pipe' })).toThrow('refused');
});
`;

const SLOW_TEST = `import { connect } from 'node:net';

it('holds a connection', async () => {
  const socket = connect({ host: '127.0.0.1', port: Number(process.env.ALLOWED_PORT) });
  await new Promise((resolve) => socket.once('data', resolve));
  await new Promise((resolve) => setTimeout(resolve, 300));
  socket.destroy();
});
`;

const servers: Server[] = [];

const listeningServer = async (): Promise<{
  readonly port: number;
  readonly most: () => number;
}> => {
  let open = 0;
  let most = 0;
  const server = createServer((socket) => {
    open += 1;
    most = Math.max(most, open);
    socket.on('close', () => {
      open -= 1;
    });
    socket.on('error', () => undefined);
    socket.write('hello');
  }).listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  return { port: (server.address() as AddressInfo).port, most: () => most };
};

describe.each<ToolName>(['Jest', 'Vitest'])('with %s', (tool) => {
  let repo: PlayRepo;
  let engine: EngineProcess;
  let otherPort: number;
  let mostConnections: () => number;
  let wasReadyBeforeThePlay: boolean;

  beforeAll(async () => {
    const [service, allowed, other] = [
      await listeningServer(),
      await listeningServer(),
      await listeningServer(),
    ];
    otherPort = other.port;
    mostConnections = allowed.most;
    repo = playRepo({
      base: {
        ...TOOL_FILES[tool],
        '.gitignore': 'node_modules\n.env\nprograms\n',
        'config/.env.test': 'PASSWORD=old\n',
        'src/shop.ts': 'export const shop = 1;\n',
        'test/a-slow.test.ts': SLOW_TEST,
        'test/b-slow.test.ts': SLOW_TEST,
        'test/guard.test.ts': GUARD_TEST,
      },
      branch: { 'config/.env.test': 'PASSWORD=new\n' },
    });
    writeFileSync(join(repo.folder, '.env'), 'PASSWORD=real\n');
    const programs = join(repo.folder, 'programs');
    mkdirSync(programs);
    writeFileSync(join(programs, 'corner-shop'), '#!/bin/sh\nprintf open\n', { mode: 0o755 });
    engine = startEngine(await builtEngine(), {
      ...process.env,
      PATH: `${process.env['PATH'] ?? ''}:${programs}`,
      OF_THE_ENGINE: 'a secret',
      ELECTRON_RUN_AS_NODE: '1',
    });
    engine.send(
      startMessageFor(repo, {
        environment: {
          SHOP: 'corner shop',
          SERVICE: `http://localhost:${service.port}`,
          ALLOWED_PORT: `${allowed.port}`,
          OTHER_PORT: `${other.port}`,
        },
        allowedAddresses: [`127.0.0.1:${allowed.port}`],
      }),
    );
    const { version, scenarios } = await engine.until(
      (message): message is ScenariosMessage => message.kind === 'scenarios',
    );
    await engine.ask('play', version, scenarios[0]?.id ?? '');
    wasReadyBeforeThePlay = engine.messages.some(
      (message) => message.kind === 'state' && message.phase === 'ready',
    );
    await engine.ready();
  });

  afterAll(() => {
    engine.closeInput();
    for (const server of servers.splice(0)) server.close();
  });

  const outcomes = (name: string): readonly string[] =>
    (['old', 'new'] as const).map((version) => scenarioNamed(engine, version, name).outcome);

  describe('the guard', () => {
    it('keeps a write to the repo away from the disk', () => {
      expect(outcomes('writes to the repo')).toEqual(['passed', 'passed']);
      expect(existsSync(join(repo.folder, 'src/written.ts'))).toBe(false);
      expect(readFileSync(join(repo.folder, 'src/shop.ts'), 'utf8')).toBe(
        'export const shop = 1;\n',
      );
    });

    it('gives an empty text for each env file, also for one that git holds', () => {
      expect(outcomes('reads the env files')).toEqual(['passed', 'passed']);
    });

    it('gives the tests only the variables of the start message', () => {
      expect(outcomes('reads its variables')).toEqual(['passed', 'passed']);
    });

    it('leaves the programs on the PATH of the user', () => {
      expect(outcomes('starts a program of the user')).toEqual(['passed', 'passed']);
    });

    it('opens the addresses of this machine in a variable, and the allowed addresses', () => {
      expect(outcomes('reaches the address in a variable')).toEqual(['passed', 'passed']);
      expect(outcomes('reaches the allowed address')).toEqual(['passed', 'passed']);
    });

    it.each([
      ['does not reach another address of this machine', () => [`tcp 127.0.0.1:${otherPort}`]],
      ['does not reach another machine', () => ['tcp shop.example:443', 'tcp prices.example:443']],
      ['does not reach another machine from a process of its own', () => ['tcp mail.example:25']],
    ])('refuses each other address and lists it: %s', async (name, addresses) => {
      expect(outcomes(name)).toEqual(['passed', 'passed']);
      const { refusedAddresses } = await recordingOf(engine, 'new', name);
      expect(refusedAddresses).toEqual(addresses());
    });

    it('refuses a program that Callmap cannot change', () => {
      expect(outcomes('does not reach this machine from a program with no guard in it')).toEqual([
        'passed',
        'passed',
      ]);
    });

    it('lists no address in a scenario that asked for none', async () => {
      const { refusedAddresses } = await recordingOf(engine, 'new', 'writes to the repo');
      expect(refusedAddresses).toEqual([]);
    });
  });

  describe('tests that can share a database', () => {
    it('run one at a time', () => {
      expect(outcomes('holds a connection')).toEqual(['passed', 'passed']);
      expect(mostConnections()).toBe(1);
    });

    it('wait for a play, because the user waits for it', () => {
      expect(wasReadyBeforeThePlay).toBe(false);
    });
  });
});
