import type { AppDocument } from '../format/app-document.js';
import type { AppPageBody } from '../validate/page-body.js';
import { linesOfHost } from './describe-host.js';
import { linesOfWidgets } from './describe-widgets.js';
import { operationsOf, textOfJson, widgetTypesOf } from './example-operations.js';
import type {
  DescribeAppFormatOptions,
  DescribePageFormatOptions,
  FormatOptions,
} from './format-options.js';
import { checkedFormatOptions } from './format-options.js';
import { DOCUMENT_RULES } from './rules/document-part-rules.js';
import { EXPRESSION_RULES } from './rules/expression-rules.js';
import type { FormatRule } from './rules/format-rule.js';
import { linesOfRules, NO_CHECK_SENTENCE } from './rules/format-rule.js';
import { HANDLER_RULES } from './rules/handler-rules.js';
import { NAME_RULES } from './rules/name-rules.js';
import { OPERATION_RULES } from './rules/operation-rules.js';
import { PAGE_RULES } from './rules/page-rules.js';
import { SOURCE_RULES } from './rules/source-rules.js';
import { WIDGET_RULES } from './rules/widget-rules.js';
import { WORK_RULES } from './rules/work-rules.js';
import { nameText } from './type-text.js';

/** One part of the rules. */
type RulesPart = {
  readonly title: string;
  /** A page body has no dialogs, so its text has another title for one part. */
  readonly titleForPage?: string;
  readonly rules: readonly FormatRule[];
};

/** The parts of the rules in their order. The operations are the last ones. */
const RULES_BY_PART: readonly RulesPart[] = [
  { title: 'Your work', rules: WORK_RULES },
  { title: 'The document', rules: DOCUMENT_RULES },
  { title: 'Names', rules: NAME_RULES },
  { title: 'Pages and dialogs', titleForPage: 'The page body', rules: PAGE_RULES },
  { title: 'Widgets', rules: WIDGET_RULES },
  { title: 'Expressions', rules: EXPRESSION_RULES },
  { title: 'Sources', rules: SOURCE_RULES },
  { title: 'Handlers', rules: HANDLER_RULES },
  { title: 'Operations', rules: OPERATION_RULES },
];

function partOf(title: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : [`## ${title}\n${lines.join('\n')}`];
}

function linesOfValidators({ texts }: FormatOptions): string[] {
  const lines = Object.entries(texts.validators ?? {}).map(
    ([type, text]) => `- ${nameText(type)}: ${text}`,
  );
  return lines.length === 0
    ? []
    : [
        'A `validator` has one of these types, and only the rules in the line of its type.',
        ...lines,
      ];
}

/** Gives an example only when a document can use each of its widget types. */
function usableExample<Example extends AppDocument | AppPageBody>(
  example: Example | undefined,
  { listedTypes }: FormatOptions,
): Example | undefined {
  const isUsable =
    example !== undefined && widgetTypesOf(example).every((type) => listedTypes.includes(type));
  return isUsable ? example : undefined;
}

function linesOfExample(options: FormatOptions, text: 'app' | 'page'): string[] {
  const { exampleApp, examplePage } = options.texts;
  if (text === 'page') {
    const page = usableExample(examplePage, options);
    return page === undefined ? [] : [textOfJson(page)];
  }
  const app = usableExample(exampleApp, options);
  return app === undefined
    ? []
    : [
        'This list makes a complete app from a new one, which has only the page `home` with an empty `body`. Its requests are only for the example.',
        textOfJson(operationsOf(app)),
      ];
}

function describeFormat(options: FormatOptions, text: 'app' | 'page', title: string): string {
  const isApp = text === 'app';
  const rulesByPart = RULES_BY_PART.flatMap(({ title: titleForApp, titleForPage, rules }) => {
    const titleOfPart = isApp ? titleForApp : (titleForPage ?? titleForApp);
    return partOf(titleOfPart, linesOfRules(rules, text));
  });
  return [
    `# ${title}\n${NO_CHECK_SENTENCE}`,
    ...rulesByPart,
    ...partOf('The list of the widgets', linesOfWidgets(options, isApp)),
    ...partOf('The list of the validators', linesOfValidators(options)),
    ...partOf('An example', linesOfExample(options, text)),
    ...partOf('The host', linesOfHost(options, isApp)),
  ].join('\n\n');
}

/**
 * Explains the format of an app document to a language model that builds and changes apps: the
 * rules, the operations of `applyOperations`, the widgets of the catalog, an example, and what the
 * host declares.
 *
 * The same options give the same text, so a provider can keep it in its cache. Only the last part
 * depends on the requests and the other declarations of the host. The order counts inside the
 * catalog, the texts and each declaration, such as `requests`. The order of the options and of
 * `allowedWidgets` does not count. **The words can change in each release, also in a patch
 * release.** So compare no text with a stored one.
 *
 * The text does not say how the model sends its list of operations. Add a sentence about it.
 *
 * @param options - The catalog, the texts of its widgets, and the declarations of the host.
 * @returns The text.
 * @throws A `TypeError` for a wrong option, as `validateAppDocument` does.
 * @throws A `RangeError` for a description of the host with more than 300 characters, and for a
 * name with more than 200. Both count the characters of the JSON text.
 * @example
 * const format = describeAppFormat({ catalog, texts, requests });
 * const systemPrompt = `${format}\n\nSend each list with the function "change_app".`;
 */
export function describeAppFormat(options: DescribeAppFormatOptions): string {
  const checked = checkedFormatOptions(options, 'describeAppFormat', ['requests', 'agentWritable']);
  return describeFormat(checked, 'app', 'The format of an app document');
}

/**
 * Explains the format of one page body to a language model: the object with `states` and `body`
 * that `validatePageBody` checks. The text has no operations, no requests and no other thing of an
 * app, so say in a sentence of your own what the model sends.
 *
 * The same options give the same text. **The words can change in each release, also in a patch
 * release.**
 *
 * @param options - The catalog, the texts of its widgets, and the declarations of the host.
 * @returns The text.
 * @throws A `TypeError` for a wrong option, as `validatePageBody` does.
 * @throws A `RangeError` for a description of the host with more than 300 characters, and for a
 * name with more than 200. Both count the characters of the JSON text.
 * @example
 * const format = describePageFormat({ catalog, texts, hostEvents: { save: {} } });
 */
export function describePageFormat(options: DescribePageFormatOptions): string {
  const checked = checkedFormatOptions(options, 'describePageFormat', ['scopeRoots']);
  return describeFormat(checked, 'page', 'The format of a page body');
}
