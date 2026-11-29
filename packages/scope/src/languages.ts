/**
 * The language file rules that every distribution reads: the files of each language, the folders
 * that a walk skips and the command for the note of each language. The rules live in
 * languages.json at the root of this package, so that a new typed language needs one entry and
 * every distribution reads the same data. callmap-go embeds a copy of the file,
 * callmap-go/internal/scope/languages.json, because go install builds from the files of its module
 * only. A test fails when the 2 copies differ. languages.schema.json describes the file.
 */

import languagesFile from '../languages.json' with { type: 'json' };

export interface SkippedFolders {
  readonly skippedFolders: readonly string[];
  readonly skippedPrefixes: readonly string[];
}

export interface Language extends SkippedFolders {
  readonly language: string;
  readonly name: string;
  readonly command: string;
  readonly extensions: readonly string[];
  readonly markerFile?: string;
}

export interface Languages {
  readonly everyWalk: SkippedFolders;
  readonly languages: readonly Language[];
}

const LANGUAGES_FILE: Languages = languagesFile;

export const LANGUAGES: readonly Language[] = LANGUAGES_FILE.languages;

export const languageOf = (tag: string): Language => {
  const found = LANGUAGES.find(({ language }) => language === tag);
  if (found === undefined) throw new Error(`the languages data file holds no language ${tag}`);
  return found;
};

const skips = ({ skippedFolders, skippedPrefixes }: SkippedFolders, name: string): boolean =>
  skippedFolders.includes(name) || skippedPrefixes.some((prefix) => name.startsWith(prefix));

/** The folders that the walk of every language skips. */
export const isSkippedDirectory = (name: string): boolean => skips(LANGUAGES_FILE.everyWalk, name);

export const walkSkipsFolder = (language: Language, name: string): boolean =>
  isSkippedDirectory(name) || skips(language, name);

export const isFileOf = (language: Language, path: string): boolean =>
  language.extensions.some((extension) => path.endsWith(extension));
