import { describe, expect, it } from 'vitest';
import { FORM_SCHEMA } from './index';
import { planStandaloneValidators, VALIDATOR_TYPE_TO_DEF } from './validator-schemas';

type SchemaWithDefinitions = { $defs: Record<string, unknown> };

function rulesOf(definition: unknown): unknown {
  return (definition as { properties?: unknown }).properties;
}

describe('the schemas of the generated validators of a validator object', () => {
  const branchSpecs = planStandaloneValidators(FORM_SCHEMA).specs.filter((spec) =>
    spec.modulePath.startsWith('branch/'),
  );

  it('has one schema for the definition of each validator type', () => {
    const definitionKeys = [...new Set(Object.values(VALIDATOR_TYPE_TO_DEF))];

    expect(branchSpecs.map((spec) => spec.modulePath)).toEqual(
      definitionKeys.map((definitionKey) => `branch/${definitionKey}`),
    );
  });

  // The walk accepts a rule that is exactly one `{{ }}`. A schema that accepts it too makes
  // every generated module larger, and changes no result.
  it.each(branchSpecs)(
    'keeps only the own shape of each rule in the schema of $modulePath, also in its definitions',
    (spec) => {
      const schema = spec.derivedSchema as SchemaWithDefinitions;
      const rules = [rulesOf(schema), ...Object.values(schema.$defs).map(rulesOf)];

      expect(rules.filter((rulesOfDefinition) => rulesOfDefinition !== undefined)).not.toEqual([]);
      expect(JSON.stringify(rules)).not.toContain('oneTemplate');
    },
  );
});
