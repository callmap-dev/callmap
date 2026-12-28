import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import './idle-recorder.ts';
import { isReviewed, load, withRecorder } from './repo-code.ts';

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

const ownCode = ['transform.cjs', 'instrument.cjs'].map((name) =>
  readFileSync(load.resolve(`./${name}`)),
);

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
            isReviewed(path),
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
