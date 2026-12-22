import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { unit } from 'skillunit/vitest';
import { REPO_ROOT, readFormStylesheets, readJson } from './helpers';

const TARGET = './skills/golemui/references/styling.md#golemui-styling';

unit('styling-baseline-and-theming', { target: TARGET }, (u) => {
  const { components, shared } = readFormStylesheets();
  expect(u.section.codes()).toEqual(expect.arrayContaining([components, shared, '--gui-*']));
  expect(u.section.text.indexOf(components)).toBeLessThan(u.section.text.indexOf(shared));

  const pkg = readJson<{ exports: Record<string, unknown> }>('libs/gui/components/package.json');
  expect(Object.keys(pkg.exports)).toContain('./themes/clay.css');
  const clay = readFileSync(
    join(REPO_ROOT, 'libs/gui/components/src/styles/themes/_clay-theme.scss'),
    'utf8',
  );
  const selectorLines = clay
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /[,{]$/.test(line) && !/^(@|--|\/)/.test(line));
  expect(selectorLines.length).toBeGreaterThan(0);
  for (const line of selectorLines) expect(line).toMatch(/^\[data-theme='clay[a-z-]*'\][,{ ]*$/);
  expect(u.section.text).toContain('Clay');
});
