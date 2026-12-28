import { commands, Uri, workspace } from 'vscode';
import type { Disposable } from 'vscode';
import type { CodeVersion, Step } from '@callmap/play';
import type { StepRow } from './scenario-rows.ts';

const SCHEME = 'callmap-step';
const EARLIER = 'This document is from an earlier window. Run the tests again to see it.\n';

export interface StepDocuments extends Disposable {
  /** Opens the diff editor with the values of the step in the old and in the new code. */
  readonly compare: (row: StepRow) => Promise<void>;
}

const textOf = (step: Step | undefined): string => {
  if (step === undefined) return '';
  const { inputs, outcome, result, error } = step;
  const shown = {
    inputs: Object.fromEntries(inputs.map(({ name, value }) => [name, value])),
    outcome,
    result,
    error,
  };
  return `${JSON.stringify(shown, null, 2)}\n`;
};

export const stepDocumentsOf = (): StepDocuments => {
  const texts = new Map<string, string>();
  const provider = workspace.registerTextDocumentContentProvider(SCHEME, {
    provideTextDocumentContent: ({ query }) => texts.get(query) ?? EARLIER,
  });

  const documentOf = ({ id, name, step }: StepRow, version: CodeVersion): Uri => {
    const query = `${version} ${id}`;
    texts.set(query, textOf(step[version]));
    return Uri.from({ scheme: SCHEME, path: `/${name}.json`, query });
  };

  return {
    compare: async (row) => {
      await commands.executeCommand(
        'vscode.diff',
        documentOf(row, 'old'),
        documentOf(row, 'new'),
        `${row.name}: the old code and the new code`,
      );
    },
    dispose: () => {
      provider.dispose();
      texts.clear();
    },
  };
};
