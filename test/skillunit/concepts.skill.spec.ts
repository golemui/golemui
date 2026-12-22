import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { unit } from 'skillunit/vitest';
import { GET_CONCEPT_TOOL, getConcept, validateFormDefinition } from '@golemui/gui-mcp';
import { REPO_ROOT } from './helpers';

const CONCEPT_HEADINGS: Record<string, string> = {
  states: 'golemui-states',
  'string-interpolation': 'golemui-string-interpolation',
  'reactive-scope': 'golemui-reactive-scope',
  validation: 'golemui-validation',
  icons: 'golemui-icons',
  'host-services': 'golemui-host-services',
  'custom-widgets': 'golemui-custom-widgets',
};

const concepts = [...GET_CONCEPT_TOOL.inputSchema.properties.concept.enum];

unit(
  'concepts-index',
  { target: './skills/golemui/references/concepts.md#golemui-concept-guides' },
  (u) => {
    const listed = u.section.table('Concept');
    expect([...listed].sort()).toEqual([...concepts].sort());
    for (const concept of concepts) {
      expect(u.section.text).toContain(`(concepts/${concept}.md)`);
      expect(existsSync(join(REPO_ROOT, 'skills/golemui/references/concepts', `${concept}.md`))).toBe(
        true,
      );
    }
  },
);

for (const concept of concepts) {
  const slug = CONCEPT_HEADINGS[concept];
  if (!slug) throw new Error(`Missing heading slug mapping for concept "${concept}"`);

  unit(
    `concept-${concept}`,
    { target: `./skills/golemui/references/concepts/${concept}.md#${slug}` },
    (u) => {
      const diskPath = join(REPO_ROOT, 'skills/golemui/references/concepts', `${concept}.md`);
      const onDisk = readFileSync(diskPath, 'utf8');
      const fromMcp = getConcept({ concept });

      // Single source of truth: MCP get_concept serves the exact shared Markdown file.
      expect(fromMcp.concept).toBe(concept);
      expect(fromMcp.markdown).toBe(onDisk);
      expect(onDisk).not.toContain('<!-- skillunit:');
      expect(u.section.text.length).toBeGreaterThan(100);

      // Every JSON form block in the guide must pass schema + expression + interpolation checks cleanly.
      let formBlockCount = 0;
      for (const block of u.section.codeBlocks()) {
        if (block.lang !== 'json') continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(block.code);
        } catch {
          continue;
        }
        if (parsed && typeof parsed === 'object' && 'form' in parsed) {
          formBlockCount++;
          const result = validateFormDefinition({ formDefinition: parsed });
          expect(result.valid, `Invalid JSON form in ${concept}.md: ${JSON.stringify(result.errors)}`).toBe(
            true,
          );
          expect(result.errors).toEqual([]);
          expect(result.warnings, `Warnings in ${concept}.md`).toEqual([]);
          expect(result.expressionWarnings, `Expression warnings in ${concept}.md`).toEqual([]);
          expect(result.interpolationWarnings, `Interpolation warnings in ${concept}.md`).toEqual([]);
        }
      }
      if (['states', 'string-interpolation', 'reactive-scope', 'validation', 'icons'].includes(concept)) {
        expect(formBlockCount).toBeGreaterThan(0);
      }
    },
  );
}
