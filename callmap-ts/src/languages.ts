import { isFileOf, LANGUAGES, languageOf, walkSkipsFolder } from '@callmap/scope';
import type { Language } from '@callmap/scope';

export interface LanguageFiles {
  readonly name: string;
  readonly distribution: string;
  readonly claimsAnyOf: (inScope: readonly string[], files: readonly string[]) => boolean;
}

const foldersOf = (path: string): readonly string[] => path.split('/').slice(0, -1);

const nameOf = (path: string): string => path.split('/').at(-1) ?? path;

const markerFoldersOf = (language: Language, files: readonly string[]): ReadonlySet<string> =>
  new Set(
    files
      .filter((path) => nameOf(path) === language.markerFile)
      .map((path) => foldersOf(path).join('/')),
  );

const isBelowAMarkerFolder = (path: string, markerFolders: ReadonlySet<string>): boolean => {
  const folders = foldersOf(path);
  return (
    markerFolders.has('') ||
    folders.some((_, index) => markerFolders.has(folders.slice(0, index + 1).join('/')))
  );
};

const walkReads = (language: Language, path: string, markerFolders: ReadonlySet<string>): boolean =>
  isFileOf(language, path) &&
  !foldersOf(path).some((folder) => walkSkipsFolder(language, folder)) &&
  (language.markerFile === undefined || isBelowAMarkerFolder(path, markerFolders));

const languageFilesOf = (language: Language): LanguageFiles => ({
  name: language.name,
  distribution: language.command,
  claimsAnyOf: (inScope, files) => {
    const markerFolders = markerFoldersOf(language, files);
    return inScope.some((path) => walkReads(language, path, markerFolders));
  },
});

export const TYPESCRIPT_FILES: LanguageFiles = languageFilesOf(languageOf('typescript'));

export const LANGUAGE_FILES: readonly LanguageFiles[] = LANGUAGES.map(languageFilesOf);
