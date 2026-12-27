import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const MODULE = join(import.meta.dirname, '..', 'callmap-go');

/** Builds callmap-go from its vendored modules, with no network. */
export const buildCallmapGo = (program: string): void => {
  execFileSync('go', ['build', '-trimpath', '-o', program, '.'], {
    cwd: MODULE,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      CGO_ENABLED: '0',
      GOOS: 'linux',
      GOARCH: 'amd64',
      GOFLAGS: '-mod=vendor',
      GOPROXY: 'off',
      GOTOOLCHAIN: 'local',
      GOWORK: 'off',
    },
  });
};
