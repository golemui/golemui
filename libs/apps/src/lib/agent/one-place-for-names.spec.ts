import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The file that puts a text of a document into a text for a model. */
const FILE_WITH_THE_ESCAPES = 'data-text.ts';
/** The ways to put a name between double quotes. */
const QUOTED_NAME = [
  /JSON\.stringify/,
  /quoteText/,
  /describeValue/,
  /"\$\{/,
  /\}"/,
  /"['`]\s*[+,]/,
  /[+,]\s*['`]"/,
];

const filesIn = (directory: string): string[] => {
  return readdirSync(directory).filter((name) => name.endsWith('.ts') && !name.includes('.spec.'));
};
const sourceFiles = filesIn(__dirname);
/** The rules of the format. `format-rule.ts` only joins them. */
const ruleFiles = filesIn(join(__dirname, 'rules')).filter((name) => name !== 'format-rule.ts');
const sourceOf = (name: string): string => readFileSync(join(__dirname, name), 'utf8');
const findingsIn = (source: string): string[] =>
  source.split('\n').filter((line) => QUOTED_NAME.some((pattern) => pattern.test(line)));

describe('the files that write texts for a model', () => {
  it('are the ones that this spec reads', () => {
    expect(sourceFiles).toContain(FILE_WITH_THE_ESCAPES);
    expect(sourceFiles.length).toBeGreaterThan(2);
    expect(ruleFiles).toContain('work-rules.ts');
  });

  it.each(sourceFiles.filter((name) => name !== FILE_WITH_THE_ESCAPES))(
    'put no name between quotes in %s, because only data-text.ts escapes a name',
    (name) => {
      expect(findingsIn(sourceOf(name))).toEqual([]);
    },
  );

  it.each(ruleFiles)('have only constant words in rules/%s, so no name of a host', (name) => {
    const source = sourceOf(join('rules', name));
    const imports = [...source.matchAll(/ from '([^']+)'/g)].map(([, path]) => path);

    // With no function and no other import, no name can come into the words.
    expect(new Set(imports)).toEqual(new Set(['./format-rule.js']));
    expect(source).not.toMatch(/^(?:export )?(?:function |const .*=> )/m);
  });

  it.each([
    '`page "${id}"`',
    "'page ' + JSON.stringify(id)",
    'quoteText(id)',
    '`${\'"\'}${id}"`',
    "'page \"' + id",
    "id + '\" is unknown'",
    "['page \"', id].join('')",
  ])('would have a finding for %s', (line) => {
    expect(findingsIn(line)).toEqual([line]);
  });
});
