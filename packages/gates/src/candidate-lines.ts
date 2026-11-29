import type { GraphDocument } from '@callmap/graph-document';
import type { SourceTexts } from '@callmap/review-input';

export interface SourceLine {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

interface BlockComment {
  readonly opensOn: (text: string) => boolean;
  readonly closesOn: (text: string) => boolean;
}

interface LineRule {
  readonly commentMarkers: readonly string[];
  readonly blockComment: BlockComment;
  readonly canHoldCall: (text: string) => boolean;
}

const holdsOpeningParenthesis = (text: string): boolean => text.includes('(');

const C_STYLE_RULE: LineRule = {
  commentMarkers: ['//', '/*'],
  blockComment: {
    opensOn: (text) => {
      const trimmed = text.trim();
      return trimmed.startsWith('/*') && !trimmed.slice(2).includes('*/');
    },
    closesOn: (text) => text.includes('*/'),
  },
  canHoldCall: holdsOpeningParenthesis,
};

const filesOf = (documents: readonly GraphDocument[]): ReadonlySet<string> =>
  new Set(documents.flatMap((document) => document.files));

const isCandidate = (text: string, rule: LineRule): boolean => {
  const trimmed = text.trim();
  return (
    trimmed !== '' &&
    !rule.commentMarkers.some((marker) => trimmed.startsWith(marker)) &&
    rule.canHoldCall(trimmed)
  );
};

const candidatesOfFile = (file: string, source: string, rule: LineRule): readonly SourceLine[] => {
  const candidates: SourceLine[] = [];
  let inBlockComment = false;
  source.split('\n').forEach((rawText, index) => {
    const text = rawText.replace(/\r$/, '');
    if (inBlockComment) inBlockComment = !rule.blockComment.closesOn(text);
    else if (rule.blockComment.opensOn(text)) inBlockComment = true;
    else if (isCandidate(text, rule)) candidates.push({ file, line: index + 1, text });
  });
  return candidates;
};

const byCodePoint = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

export const candidateLinesOf = (
  sources: SourceTexts,
  documents: readonly GraphDocument[],
): readonly SourceLine[] => {
  const files = filesOf(documents);
  return Object.keys(sources)
    .sort(byCodePoint)
    .flatMap((file) => {
      if (!files.has(file))
        throw new Error(`The branch source ${file} is in no graph document of the branch.`);
      return candidatesOfFile(file, sources[file] ?? '', C_STYLE_RULE);
    });
};

export const inFileAndLineOrder = (lines: readonly SourceLine[]): readonly SourceLine[] =>
  [...lines].sort((left, right) => byCodePoint(left.file, right.file) || left.line - right.line);
