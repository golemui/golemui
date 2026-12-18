import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { unit } from 'skillunit/vitest';
import { REPO_ROOT, readFormStylesheets, readJson } from './helpers';

const TARGET = './skills/golemui/references/styling.md';

unit('styling-baseline', { target: TARGET }, (u) => {
  const { components, shared } = readFormStylesheets();
  u.markdown(
    [
      `Baseline: import \`${components}\` and then \`${shared}\``,
      'once (mandatory). On top of that there are',
      'three layers — fetch the page before writing CSS, the variable names are not guessable:',
    ].join('\n'),
  );
});

unit('styling-theming', { target: TARGET }, (u) => {
  // The Clay theme ships with the components, and applies where an element opts in to it, so a
  // form can take it while the rest of the page does not.
  const components = readJson<{ exports: Record<string, unknown> }>(
    'libs/gui/components/package.json',
  );
  expect(Object.keys(components.exports)).toContain('./themes/clay.css');
  const clay = readFileSync(
    join(REPO_ROOT, 'libs/gui/components/src/styles/themes/_clay-theme.scss'),
    'utf8',
  );
  // Each line of a selector of a rule, the at-rules (`@mixin`, `@media`) and the declarations left out.
  const selectorLines = clay
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /[,{]$/.test(line) && !/^(@|--|\/)/.test(line));
  expect(selectorLines.length).toBeGreaterThan(0);
  for (const line of selectorLines) expect(line).toMatch(/^\[data-theme='clay[a-z-]*'\][,{ ]*$/);
  u.markdown(
    [
      '- **Theming** — the default theme plus the bundled "Clay" theme; themes can be scoped to a',
      '  form. https://golemui.com/json/styling/theming.md',
    ].join('\n'),
  );
});
