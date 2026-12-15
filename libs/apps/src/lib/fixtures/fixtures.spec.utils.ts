import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { AppIssue } from '../issues/app-issue.js';

/** A document of the folder `valid`. The decoder gives no issue for it. */
export type ValidDocumentFixture = {
  /** The name of the file with no extension. */
  name: string;
  document: unknown;
};

/** A wrong document of a file of the folder `invalid`. */
export type WrongDocumentFixture = {
  /** The name of the file with no extension, a colon and the name of the case. */
  name: string;
  document: unknown;
  /** Every issue that the decoder gives for the document, in order. */
  issues: AppIssue[];
};

type WrongDocumentCase = { name: string; document: unknown; issues: AppIssue[] };

/** Reads every JSON file of a folder below the fixtures, in the order of the file names. */
function readJsonFiles(folder: string): { name: string; content: unknown }[] {
  const directory = join(__dirname, folder);
  return readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => ({
      name: basename(file, '.json'),
      content: JSON.parse(readFileSync(join(directory, file), 'utf8')),
    }));
}

/**
 * Reads the documents that the format allows.
 *
 * @returns One fixture for each file of the folder `valid`.
 */
export function readValidDocuments(): ValidDocumentFixture[] {
  return readJsonFiles('valid').map((file) => ({ name: file.name, document: file.content }));
}

/**
 * Reads the documents that the format does not allow.
 *
 * `JSON.parse` makes a key `__proto__` of a file an own key of its object, as it is for a
 * document that a host loads.
 *
 * @returns One fixture for each case of each file of the folder `invalid`.
 */
export function readWrongDocuments(): WrongDocumentFixture[] {
  return readJsonFiles('invalid').flatMap((file) =>
    (file.content as WrongDocumentCase[]).map((wrongCase) => ({
      name: `${file.name}: ${wrongCase.name}`,
      document: wrongCase.document,
      issues: wrongCase.issues,
    })),
  );
}
