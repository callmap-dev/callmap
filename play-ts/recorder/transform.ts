import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { instrumented } from './instrument.ts';
import { recorderSettings } from './settings.ts';

export interface TransformSettings {
  /** The transform of the repo for these files. Without it, Jest runs the files as they are. */
  readonly original?: { readonly path: string; readonly options: unknown };
}

interface TransformOptions {
  readonly configString: string;
  readonly transformerConfig?: unknown;
}

type Transformed = string | { readonly code: string };
type Process<Result> = (text: string, path: string, options: TransformOptions) => Result;

interface Transformer {
  readonly process?: Process<Transformed>;
  readonly processAsync?: Process<Promise<Transformed>>;
  readonly getCacheKey?: Process<string>;
}

interface TransformerModule extends Transformer {
  readonly default?: TransformerModule;
  readonly createTransformer?: (options: unknown) => Transformer;
}

const load = createRequire(__filename);
const { repo, reviewedFiles } = recorderSettings();
const reviewed = new Set(JSON.parse(readFileSync(reviewedFiles, 'utf8')) as readonly string[]);
const ownCode = ['transform.cjs', 'instrument.cjs'].map((name) =>
  readFileSync(load.resolve(`./${name}`)),
);

const withoutARecording = {
  call: (_id: unknown, _names: unknown, _values: unknown, run: () => unknown): unknown => run(),
  expecting: (expect: unknown): unknown => expect,
};

// Jest runs the global setup and a test environment of the repo through this transform too, and they run outside a test.
Object.defineProperty(globalThis, '__callmap', { value: withoutARecording, configurable: true });

const pathInRepo = (path: string): string | undefined =>
  path.startsWith(`${repo}/`) && !path.includes('/node_modules/')
    ? path.slice(repo.length + 1)
    : undefined;

const withRecorder = (text: string, path: string): string => {
  const file = pathInRepo(path);
  if (file === undefined || path.endsWith('.json')) return text;
  // TypeScript takes a fifth of a second to load, and a run with a warm cache does not need it.
  const module = load('./instrument.cjs') as { readonly instrumented: typeof instrumented };
  return module.instrumented(file, text, reviewed.has(file));
};

const transformerOf = ({ original }: TransformSettings): Transformer => {
  if (original === undefined) return {};
  const loaded = load(original.path) as TransformerModule;
  const maker = loaded.default ?? loaded;
  return maker.createTransformer?.(original.options) ?? maker;
};

export const createTransformer = (settings: TransformSettings): Transformer => {
  const inner = transformerOf(settings);
  const innerOptionsOf = (options: TransformOptions): TransformOptions => ({
    ...options,
    transformerConfig: settings.original?.options,
  });
  return {
    getCacheKey: (text, path, options) => {
      const hash = createHash('sha1');
      for (const code of ownCode) hash.update(code);
      return hash
        .update(
          JSON.stringify([
            path,
            text,
            reviewed.has(pathInRepo(path) ?? ''),
            settings,
            options.configString,
            inner.getCacheKey?.(text, path, innerOptionsOf(options)),
          ]),
        )
        .digest('hex');
    },
    // Jest asks which of the 2 a transform has, so this one has the same.
    ...(settings.original !== undefined && inner.process === undefined
      ? {}
      : {
          process: (text: string, path: string, options: TransformOptions) => {
            const code = withRecorder(text, path);
            return inner.process?.(code, path, innerOptionsOf(options)) ?? { code };
          },
        }),
    ...(inner.processAsync === undefined
      ? {}
      : {
          processAsync: async (text: string, path: string, options: TransformOptions) => {
            const code = withRecorder(text, path);
            return (await inner.processAsync?.(code, path, innerOptionsOf(options))) ?? { code };
          },
        }),
  };
};
