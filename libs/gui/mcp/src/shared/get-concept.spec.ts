import { describe, expect, it } from 'vitest';
import { validateFormDefinition } from '../json/validate-form-definition';
import { GET_CONCEPT_TOOL, getConcept } from './get-concept';

// Every concept guide is shared Markdown from `skills/golemui/references/concepts/*.md`.
// Extract JSON form examples and verify them against `validateFormDefinition`.

function extractFormJsonBlocks(markdown: string): unknown[] {
  const blocks: unknown[] = [];
  for (const match of markdown.matchAll(/```json\n([\s\S]*?)\n```/g)) {
    const parsed = JSON.parse(match[1]) as Record<string, unknown>;
    if (Array.isArray(parsed['form'])) blocks.push(parsed);
  }
  return blocks;
}

describe('shared concept guides', () => {
  for (const concept of GET_CONCEPT_TOOL.inputSchema.properties.concept.enum) {
    it(`loads "${concept}" markdown and validates its form examples`, () => {
      const { markdown } = getConcept({ concept });
      expect(markdown.length).toBeGreaterThan(100);
      const examples = extractFormJsonBlocks(markdown);
      for (const example of examples) {
        const result = validateFormDefinition({ formDefinition: example });
        expect(result.errors).toEqual([]);
        expect(result.interpolationWarnings).toEqual([]);
        expect(result.expressionWarnings).toEqual([]);
        expect(result.valid).toBe(true);
      }
    });
  }

  it('string-interpolation explains validator slot rule', () => {
    const { markdown } = getConcept({ concept: 'string-interpolation' });
    expect(markdown).toContain('A rule of a validator object that is exactly one slot');
    expect(markdown).toContain('"minimum": "{{$form.lowest}}"');
  });

  it('validation documents conditional required + const checkbox rules', () => {
    const { markdown } = getConcept({ concept: 'validation' });
    expect(markdown).toContain('"required": "{{$form.isCompany}}"');
    expect(markdown).toContain('"const": "{{$form.isCompany ? true : null}}"');
  });
});
