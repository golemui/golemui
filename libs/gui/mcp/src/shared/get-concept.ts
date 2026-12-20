/// <reference path="./raw-md.d.ts" />
import customWidgetsMd from '../../../../../skills/golemui/references/concepts/custom-widgets.md?raw';
import hostServicesMd from '../../../../../skills/golemui/references/concepts/host-services.md?raw';
import iconsMd from '../../../../../skills/golemui/references/concepts/icons.md?raw';
import reactiveScopeMd from '../../../../../skills/golemui/references/concepts/reactive-scope.md?raw';
import statesMd from '../../../../../skills/golemui/references/concepts/states.md?raw';
import stringInterpolationMd from '../../../../../skills/golemui/references/concepts/string-interpolation.md?raw';
import validationMd from '../../../../../skills/golemui/references/concepts/validation.md?raw';

export type GetConceptInput = {
  concept: string;
};

export type GetConceptResult = {
  concept: string;
  markdown: string;
};

/**
 * Shared single-source-of-truth concept guides, imported directly from
 * `skills/golemui/references/concepts/*.md` so the Agent Skill and MCP server
 * never drift apart.
 */
const CONCEPTS: Record<string, string> = {
  states: statesMd,
  'string-interpolation': stringInterpolationMd,
  'reactive-scope': reactiveScopeMd,
  validation: validationMd,
  icons: iconsMd,
  'host-services': hostServicesMd,
  'custom-widgets': customWidgetsMd,
};

export function getConcept(input: GetConceptInput): GetConceptResult {
  const markdown = CONCEPTS[input.concept];
  if (!markdown) {
    const known = Object.keys(CONCEPTS)
      .sort()
      .map((c) => `\`${c}\``)
      .join(', ');
    throw new Error(`Unknown concept \`${input.concept}\`. Known concepts: ${known}.`);
  }
  return { concept: input.concept, markdown };
}

export const GET_CONCEPT_TOOL = {
  name: 'get_concept',
  description:
    'Return a detailed guide for a cross-cutting GolemUI form concept — things that span multiple ' +
    'widgets and affect the whole form, rather than the API of a single widget. ' +
    'Call this when you need to: ' +
    '(1) conditionally show or hide widgets (`include`/`exclude`) — both the named-state form (`in`/`from`) and the inline `when` expression form are covered under the `states` concept; ' +
    '(2) change a widget\'s props based on form state (state-suffixed props like `"label.stateName": "…"`); ' +
    '(3) understand what `$form`, `$meta`, `$errors`, `$formIsInvalid`, and `$fn` are and how to reference form data in reactive expressions — use the `reactive-scope` concept; ' +
    '(4) write validators with custom error messages, make a checkbox mandatory, or gate a submit button on validity — use the `validation` concept (it covers three non-obvious traps: no validation at mount, boolean `required` vs `const`, and the `invalid` message); ' +
    '(5) add icons to widgets — use the `icons` concept; ' +
    '(6) use a custom widget, or name its `type` — use the `custom-widgets` concept. ' +
    'Currently supported concepts: `states`, `string-interpolation`, `reactive-scope`, `validation`, `icons`, `host-services`, `custom-widgets`.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      concept: {
        type: 'string' as const,
        description:
          'The concept to explain. Currently supported: `"states"`, `"string-interpolation"`, ' +
          '`"reactive-scope"`, `"validation"`, `"icons"`, `"host-services"`, `"custom-widgets"`.',
        enum: Object.keys(CONCEPTS),
      },
    },
    required: ['concept'],
  },
} as const;
