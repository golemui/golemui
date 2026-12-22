import {
  array,
  boolean,
  Decoder,
  discriminatedUnion,
  err,
  lazy,
  literal,
  number,
  object,
  ok,
  oneOf,
  optional,
  string,
  succeed,
  type FromDecoder,
} from 'ts.data.json';
import { type Localizable, type TranslationConfig } from './i18n.js';
import { type DotPath, type ReactiveExpression, type Uid, type UiState } from './shared.js';
import { functionInDefinitionMessage, noFunction, objectWithSuffix } from './utils/decoder.js';
import { forbiddenPathSegmentIssue } from './utils/object.js';
import { type AllSuffixable, type SomeSuffixable } from './utils/suffixable.js';
import { derivedInputUid, writtenUidIssue } from './utils/widget-uid.js';

// --------------------------------
//
// Types
//
// --------------------------------

/**
 * The widget type identifier used to resolve the corresponding UI component from the registry.
 * Examples: 'textinput', 'textarea', 'password', 'grid', 'tabs', 'markdown', 'alert'
 */
export type WidgetType = string;

type ReactiveWidgetPropertyValue<T> = ReactiveExpression | T;

/**
 * A text that is exactly one `{{ }}`. The form gives the result of its expression with its type.
 * The type does not check that the first `}}` is the end of the text: `'{{ a }}{{ b }}'` has this
 * type, and the form gives a text for it.
 *
 * A text that the definition writes needs no cast. A variable of type `string` does.
 *
 * @example
 * ```typescript
 * const limitOf = (field: string): OneTemplate => `{{ $form.${field} }}`;
 * const validator = { type: 'number', minimum: limitOf('lowest') } as const;
 *
 * const rules: string = readRulesTemplate();
 * const input = { kind: 'input', type: 'textinput', path: 'email', validator: rules as OneTemplate };
 * ```
 */
export type OneTemplate = `{{${string}}}`;

/**
 * A validator object of a form definition. Each optional key also takes a text that is exactly
 * one `{{ }}`: the form gives the validators the result of its expression, and it leaves the key
 * out when the result is `null` or `undefined`. The form evaluates these texts only in a plain
 * object, and a type cannot tell a plain object from an object of a class. A key that the
 * validator type requires, such as `type`, takes no `{{ }}`, because it cannot be left out. A
 * validator that is a function, a list or no object keeps its type.
 */
type ValidatorWithOneTemplateRules<V> = unknown extends V
  ? V
  : V extends (...args: never[]) => unknown
    ? V
    : V extends readonly unknown[]
      ? V
      : V extends object
        ? { [K in keyof V]: Record<never, never> extends Pick<V, K> ? V[K] | OneTemplate : V[K] }
        : V;

/**
 * The shape of a prop whose value is a widget of the form definition, such as the row template of
 * a repeater. The form reads that widget as it is and evaluates no `{{ }}` in its place. The
 * `kind` is one of the widget kinds, so a data object whose `kind` is any text is no widget.
 */
type WidgetAsProp = { kind: 'display' | 'input' | 'action' | 'layout'; type: WidgetType };

/**
 * An event expression is basically a way to send an event `loadData` for the forms engine runtime to process.
 */
type EventExpression = string;

/**
 * The events of a widget. Each value is the name of the event that the form sends to the host.
 *
 * @typeParam StateKeys - The state names that a suffixed key can use.
 *
 * @example
 * ```typescript
 * const on: On<'editing'> = { click: 'save', 'click.editing': 'saveDraft' };
 * ```
 */
export type On<StateKeys extends UiState = never> = AllSuffixable<
  {
    load?: EventExpression;
    click?: EventExpression;
    change?: EventExpression;
    filter?: EventExpression;
    blur?: EventExpression;
  },
  StateKeys
>;

/**
 * The events of a display widget: only `click`, also with a state suffix. A display sends no
 * other event, so the type has no other key.
 *
 * @typeParam StateKeys - The state names that a suffixed key can use.
 */
type DisplayOn<StateKeys extends UiState = never> = AllSuffixable<
  { click?: EventExpression },
  StateKeys
>;

/**
 * The fields that every widget kind has.
 *
 * @typeParam StateKeys - The state names that a suffixed key can use.
 * @typeParam _FormType - The shape of the form data. No field reads it. It stays so that the
 *   type arguments after it keep their positions.
 * @typeParam Props - The props of the widget type.
 */
export type BaseWidget<
  StateKeys extends UiState = never,
  _FormType extends Record<string, any> = any,
  Props extends Record<string, any> = any,
> = {
  // kind: 'display' | 'action' | 'input' | 'layout';
  uid: Uid;
  type: WidgetType;
  size?: number;
  include?: { in: StateKeys[] } | { when: ReactiveExpression };
  exclude?: { from: StateKeys[] } | { when: ReactiveExpression };

  /**
   * Non-core properties e.g. text, level...
   * props can be suffixed with state keys. e.g. { props: {text: 'Login', 'text.register': 'Register'} }
   */
  props?: AllSuffixable<MakeProps<Props>, StateKeys>;
};

type MakeProps<Props extends Record<string, any> = any> = {
  [K in keyof Props]: Props[K] extends string | (string | undefined)
    ? // We reconstruct the union to preserve literals.
      // 1. Props[K]: Keeps e.g. 'horizontal' | 'vertical'
      // 2. Exclude<Localizable, string>: Adds the object part of Localizable { key: ... }
      // 3. (string & {}): Adds generic string support WITHOUT swallowing the literals
      // 4. OneTemplate: Stays when a mapped type over this union loses (string & {})
      Props[K] | Exclude<Localizable, string> | (string & {}) | OneTemplate
    : NonNullable<Props[K]> extends WidgetAsProp
      ? Props[K]
      : Props[K] | OneTemplate;
};

export type DisplayWidget<
  StateKeys extends UiState = never,
  FormType extends Record<string, any> = any,
  Props extends Record<string, any> = any,
> = SomeSuffixable<
  BaseWidget<StateKeys, FormType, Props> & { kind: 'display'; on?: DisplayOn<StateKeys> },
  never,
  StateKeys
>;

export type ActionWidget<
  StateKeys extends UiState = never,
  FormType extends Record<string, any> = any,
  Props extends Record<string, any> = any,
> = SomeSuffixable<
  BaseWidget<StateKeys, FormType, Props> & {
    kind: 'action';
    actionType?: 'button' | 'submit';
    label?: ReactiveWidgetPropertyValue<Localizable>;
    disabled?: boolean | { when: ReactiveExpression };
    on?: On<StateKeys>;
  },
  'disabled' | 'label' | 'size',
  StateKeys
>;

export type InputWidget<
  T,
  StateKeys extends UiState = never,
  FormType extends Record<string, any> = any,
  Props extends Record<string, any> = any,
  V = any,
> = SomeSuffixable<
  BaseWidget<StateKeys, FormType, Props> & {
    kind: 'input';
    path: DotPath;
    label?: ReactiveWidgetPropertyValue<Localizable>;
    disabled?: boolean | { when: ReactiveExpression };
    readonly?: boolean | { when: ReactiveExpression };
    on?: On<StateKeys>;
    defaultValue?: T;
    // A text that is exactly one `{{ }}` gives the validator: the result of its expression. In
    // a validator that is a plain object, it gives the value of one rule. The union has `V` too:
    // TypeScript does not resolve the mapped type while `V` is a type parameter.
    validator?: OneTemplate | V | ValidatorWithOneTemplateRules<V>;
  },
  'disabled' | 'readonly' | 'label' | 'validator' | 'size',
  StateKeys
>;

type LayoutChildren<
  StateKeys extends UiState = never,
  FormType extends Record<string, any> = any,
> = (
  | DisplayWidget<StateKeys, FormType>
  | InputWidget<any, StateKeys, FormType>
  | LayoutWidget<StateKeys, FormType>
  | ActionWidget<StateKeys, FormType>
)[];

export type LayoutWidget<
  StateKeys extends UiState = never,
  FormType extends Record<string, any> = any,
  Props extends Record<string, any> = any,
  Children extends FormWidget<StateKeys, FormType>[] = LayoutChildren<StateKeys, FormType>,
> = SomeSuffixable<
  BaseWidget<StateKeys, FormType, Props> & {
    kind: 'layout';
    on?: On<StateKeys>;
    // ⚠️ This should be FormWidget, but types cannot reference themselves. Keep in sync!
    children: Children;
  },
  'size',
  StateKeys
>;

/**
 * A widget of a form definition: a display, an input, a layout or an action widget. A widget is
 * an object, never a function.
 *
 * @typeParam StateKeys - The state names that a suffixed key can use.
 * @typeParam FormType - The shape of the form data. No field reads it. It stays so that
 *   `Validator` keeps its position.
 * @typeParam Validator - The validator type of an input widget of this union. An input inside
 *   the `children` of a layout has the default type. The default is `any`, because only the
 *   validators of the widget set know which values they accept.
 */
// ⚠️ When updating, update LayoutWidget['children'] too!
export type FormWidget<
  StateKeys extends UiState = never,
  FormType extends Record<string, any> = any,
  Validator = any,
> =
  | DisplayWidget<StateKeys, FormType>
  | InputWidget<any, StateKeys, FormType, any, Validator>
  | LayoutWidget<StateKeys, FormType>
  | ActionWidget<StateKeys, FormType>;

// --------------------------------
//
// Type guards
//
// --------------------------------

export const isActionWidget = <
  StateKeys extends string,
  FormType extends Record<string, any> = any,
>(
  widget: FormWidget<StateKeys, FormType>,
): widget is ActionWidget<StateKeys, FormType> => widget.kind === 'action';

export const isInputWidget = <
  T,
  StateKeys extends string,
  FormType extends Record<string, any> = any,
>(
  widget: FormWidget<StateKeys, FormType>,
): widget is InputWidget<T, StateKeys, FormType> => widget.kind === 'input';

export const isLayoutWidget = <
  StateKeys extends string,
  FormType extends Record<string, any> = any,
>(
  widget: FormWidget<StateKeys, FormType>,
): widget is LayoutWidget<StateKeys, FormType> => widget.kind === 'layout';

// --------------------------------
//
// Json Decoder
//
// --------------------------------

const inDecoder = object({ in: array(string()) });
type In = FromDecoder<typeof inDecoder>;

const whenDecoder = object({ when: string() });
type When = FromDecoder<typeof whenDecoder>;

// include
const includeDecoder = oneOf<In | When>([inDecoder, whenDecoder]);

const fromDecoder = object({ from: array(string()) });
type From = FromDecoder<typeof fromDecoder>;

// exclude
const excludeDecoder = oneOf<From | When>([fromDecoder, whenDecoder]);

// disable / readonly
const boolWhenDecoder = oneOf<boolean | When>([boolean(), whenDecoder]);

const onDecoder = objectWithSuffix({
  load: { suffixed: true, decoder: optional(string()) },
  click: { suffixed: true, decoder: optional(string()) },
  change: { suffixed: true, decoder: optional(string()) },
  filter: { suffixed: true, decoder: optional(string()) },
  blur: { suffixed: true, decoder: optional(string()) },
});

// A display sends only `click`. Another event name is dropped, as `onDecoder` drops an unknown
// name.
const displayOnDecoder = objectWithSuffix({
  click: { suffixed: true, decoder: optional(string()) },
});

const translationConfigDecoder = object<TranslationConfig>({
  key: string(),
  default: optional(string()),
  params: optional(succeed()),
});
const localizableDecoder = oneOf<Localizable>([string(), translationConfigDecoder]);

const optionalStringDecoder = optional(string());

// A missing uid is filled in later: an input gets `<path>-<type>` (`inputWidgetDecoder`), and every
// other widget a position uid (`assignDeterministicUids`). Rejecting a written uid at decode names
// the widget in the form health message.
const uidDecoder = new Decoder<Uid | undefined>((json: unknown) => {
  if (typeof json !== 'string') {
    return optionalStringDecoder.decode(json);
  }
  const issue = writtenUidIssue(json);
  return issue === undefined ? ok(json) : err([{ message: issue, path: [] }]);
});

// Nothing calls a prop that is a function, so it is an issue. A function deeper inside a prop
// value is not checked: what a list or an object of a prop holds belongs to the widget.
const propsDecoder = optional(
  new Decoder<Record<string, any>>((json: unknown) => {
    if (typeof json === 'object' && json !== null) {
      for (const key of Object.keys(json)) {
        if (typeof (json as Record<string, unknown>)[key] === 'function') {
          return err([{ message: functionInDefinitionMessage, path: [key] }]);
        }
      }
    }
    return ok(json as Record<string, any>);
  }),
);

// The path writers throw on these segments too. Rejecting them at decode names the widget in the
// form health message, and the `unset` of a hidden input at submit never throws.
const inputPathDecoder = new Decoder<DotPath>((json: unknown) => {
  if (typeof json !== 'string') {
    return string().decode(json);
  }
  const issue = forbiddenPathSegmentIssue(json);
  return issue === undefined ? ok(json) : err([{ message: issue, path: [] }]);
});

const widgetTypeDecoder = string();

// The rows of a repeater are built from its path and its row layout, which only an input has.
const typeOfNonInputDecoder = new Decoder<WidgetType>((json: unknown) => {
  if (json === 'repeater') {
    return err([
      {
        message:
          'The type "repeater" needs "kind": "input", a "path" and a row layout in "props.template".',
        path: [],
      },
    ]);
  }
  return widgetTypeDecoder.decode(json);
});

const displayWidgetDecoder = objectWithSuffix<DisplayWidget<string>>({
  kind: { decoder: literal('display') },
  uid: { decoder: uidDecoder },
  type: { decoder: typeOfNonInputDecoder },
  size: { suffixed: true, decoder: optional(number()) },
  include: { decoder: optional(includeDecoder) },
  exclude: { decoder: optional(excludeDecoder) },
  on: { decoder: optional(displayOnDecoder) },
  props: { decoder: propsDecoder },
});

const actionWidgetDecoder = objectWithSuffix<ActionWidget<string>>({
  kind: { decoder: literal('action') },
  uid: { decoder: uidDecoder },
  type: { decoder: typeOfNonInputDecoder },
  actionType: {
    decoder: optional(oneOf([literal('button'), literal('submit')])),
  },
  size: { suffixed: true, decoder: optional(number()) },
  include: { decoder: optional(includeDecoder) },
  exclude: { decoder: optional(excludeDecoder) },
  label: { suffixed: true, decoder: optional(localizableDecoder) },
  disabled: { suffixed: true, decoder: optional(boolWhenDecoder) },
  on: { decoder: optional(onDecoder) },
  props: { decoder: propsDecoder },
});

const inputWidgetDecoder = objectWithSuffix<InputWidget<any, string>>({
  kind: { decoder: literal('input') },
  uid: { decoder: uidDecoder },
  type: { decoder: string() },
  size: { suffixed: true, decoder: optional(number()) },
  include: { decoder: optional(includeDecoder) },
  exclude: { decoder: optional(excludeDecoder) },
  disabled: { suffixed: true, decoder: optional(boolWhenDecoder) },
  readonly: { suffixed: true, decoder: optional(boolWhenDecoder) },
  on: { decoder: optional(onDecoder) },
  props: { decoder: propsDecoder },
  label: { suffixed: true, decoder: optional(localizableDecoder) },
  path: { decoder: inputPathDecoder },
  defaultValue: { decoder: optional(succeed()) },
  validator: { suffixed: true, decoder: optional(succeed()) },
}).flatMap(
  (ctrl) =>
    new Decoder<InputWidget<any, string>>(() => {
      const transformed = { ...ctrl };
      if (!ctrl.uid) {
        transformed.uid = derivedInputUid(ctrl.path, ctrl.type);
      }
      // TODO: no type safety in this block
      if (ctrl.type === 'repeater') {
        const props = ctrl['props'] as Record<string, any> | null | undefined;
        const template = layoutWidgetDecoder.decode(props?.['template']);
        if (!template.isOk()) {
          return err(
            template.issues.map((issue) => ({
              ...issue,
              path: ['props', 'template', ...issue.path],
            })),
          );
        }
        // Copy the props so decoding never writes into the original form definition
        transformed.props = { ...props, template: template.value };
      }
      return ok(transformed);
    }),
);

const formWidgetDecoder = lazy(
  (): Decoder<FormWidget<string>> =>
    noFunction(
      discriminatedUnion('kind', {
        input: inputWidgetDecoder,
        layout: layoutWidgetDecoder,
        display: displayWidgetDecoder,
        action: actionWidgetDecoder,
      }),
    ),
);

export const layoutWidgetDecoder = objectWithSuffix<LayoutWidget<string>>({
  kind: { decoder: literal('layout') },
  uid: { decoder: uidDecoder },
  type: { decoder: typeOfNonInputDecoder },
  size: { suffixed: true, decoder: optional(number()) },
  include: { decoder: optional(includeDecoder) },
  exclude: { decoder: optional(excludeDecoder) },
  props: { decoder: propsDecoder },
  on: { decoder: optional(onDecoder) },
  children: { decoder: array(formWidgetDecoder) },
});
