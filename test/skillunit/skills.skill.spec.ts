import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { unit } from 'skillunit/vitest';
import { displayWidgets } from '@golemui/gui-shared/internals';
import { REPO_ROOT } from './helpers';

// ---------------------------------------------------------------------------
// SKILL.md — overview and display widget examples
// ---------------------------------------------------------------------------
unit('skill-overview', { target: './skills/golemui/SKILL.md#golemui' }, (u) => {
  expect(displayWidgets).toContain('markdownText');
  expect(displayWidgets).toContain('typography');
  expect(u.section.codes()).toEqual(expect.arrayContaining(['markdownText', 'typography']));
});

// ---------------------------------------------------------------------------
// SKILL.md — every local reference link in "Where to look" resolves on disk
// ---------------------------------------------------------------------------
unit('skill-where-to-look', { target: './skills/golemui/SKILL.md#where-to-look' }, (u) => {
  const links = [...u.section.text.matchAll(/\]\((references\/[^)]+)\)/g)].map(([, p]) => p);
  expect(links.length).toBeGreaterThanOrEqual(6);
  for (const rel of links) {
    expect(existsSync(join(REPO_ROOT, 'skills/golemui', rel)), `missing ${rel}`).toBe(true);
  }
  expect(links).toContain('references/concepts.md');
});
