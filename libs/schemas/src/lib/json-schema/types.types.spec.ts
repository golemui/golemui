import { describe, expectTypeOf, it } from 'vitest';
import type { BuildContext, BuildResult, Preset, SchemaNode, WidgetBuilder } from './types';

/** Checks an object literal against `Preset`, with the check for keys that the type lacks. */
function acceptPreset(_preset: Preset): void {
  return undefined;
}

describe('the type of a preset', () => {
  it('has the members that the converter reads, and no others', () => {
    expectTypeOf<keyof Preset>().toEqualTypeOf<
      'name' | 'rules' | 'widgets' | 'validator' | 'root' | 'schemaUrl'
    >();
  });

  it('refuses a member that the converter never calls', () => {
    acceptPreset({
      name: 'acme',
      rules: [],
      widgets: {},
      validator: () => undefined,
      root: (children) => children,
      // @ts-expect-error a preset builds its groups in its own rules
      group: () => ({ kind: 'layout', type: 'group' }),
    });
  });
});

describe('the type of a widget builder', () => {
  it('returns every result that the converter reads', () => {
    expectTypeOf<WidgetBuilder>().toEqualTypeOf<
      (node: SchemaNode, context: BuildContext) => BuildResult
    >();
  });

  it('accepts a builder that renders nothing, declines or gives several widgets', () => {
    const nothing: WidgetBuilder = () => null;
    const declined: WidgetBuilder = () => undefined;
    const several: WidgetBuilder = (node) => [
      { kind: 'input', type: 'textinput', path: `${node.path}.start` },
      { kind: 'input', type: 'textinput', path: `${node.path}.end` },
    ];

    expectTypeOf([nothing, declined, several]).toEqualTypeOf<WidgetBuilder[]>();
  });

  it('needs a check before a widget field is read', () => {
    const readKind = (build: WidgetBuilder, node: SchemaNode, context: BuildContext) =>
      // @ts-expect-error the builder can give null, undefined or a list
      build(node, context).kind;

    expectTypeOf(readKind).toBeFunction();
  });
});
