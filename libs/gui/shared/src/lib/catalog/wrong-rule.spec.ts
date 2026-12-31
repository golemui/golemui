import {
  type AppRuntimeIssue,
  createAppRuntime,
  createMemoryRouter,
  createPageRuntime,
} from '@golemui/apps/runtime';
import { FormContext, type FormEvent, widgetViewModel } from '@golemui/core';
import { instancesByUid } from '@golemui/core/internals';
import { initValidators } from '@golemui/gui-validators';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guiCatalog } from './gui-catalog.generated';

type Runtime = Pick<ReturnType<typeof createPageRuntime>, 'view'>;
type JsonObject = { [key: string]: unknown };

const MESSAGE = 'This field cannot be validated';

const bodyWithRule = (rule: JsonObject) => [
  { kind: 'input', type: 'textinput', path: 'rule', label: 'Rule' },
  { kind: 'input', type: 'textinput', path: 'code', validator: { type: 'string', ...rule } },
  { kind: 'input', type: 'textinput', path: 'name', label: 'Name' },
  { kind: 'action', type: 'button', label: 'Send', actionType: 'submit' },
];

/** Does what the form component of a framework does, with no DOM. */
function shownForm({ view }: Runtime) {
  const surface = () => view.surfaces()[0];
  const withContext = (act: (context: FormContext<never>) => void) => {
    const context = new FormContext<never>();
    context.store = surface().store;
    const { key } = surface();
    const events = context.events$.subscribe((event: FormEvent) =>
      view.handleFormEvent(key, event),
    );
    const submits = context.submit$.subscribe(() => view.handleFormSubmit(key));
    act(context);
    events.unsubscribe();
    submits.unsubscribe();
  };
  return {
    type(uid: string, value: string) {
      surface().store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: uid, data: value } });
      const source = instancesByUid(surface().store.getState().instances).get(uid)?.source;
      withContext((context) => context.emitEvent('change', source as never));
    },
    messages: (uid: string) => widgetViewModel(surface().store.getState(), uid).errors,
    submit: () => withContext((context) => context.emitSubmitEvent()),
  };
}

/** Starts a page body or an app with one page, and writes down what the host gets. */
function open(
  kind: 'page' | 'app',
  rule: JsonObject,
  validators?: { string: { regularExpressions: string[] } },
) {
  const sent: JsonObject[] = [];
  const issues: AppRuntimeIssue[] = [];
  const options = {
    catalog: guiCatalog,
    validator: initValidators(),
    validators,
    onIssue: (issue: AppRuntimeIssue) => issues.push(issue),
  };
  const body = bodyWithRule(rule);
  const runtime =
    kind === 'page'
      ? createPageRuntime(body, {
          ...options,
          name: 'signup',
          onSubmit: (data) => {
            sent.push(data);
          },
        })
      : createAppRuntime(
          {
            formatVersion: 1,
            start: 'pages.signup',
            handlers: {
              send: [
                {
                  effect: 'request',
                  request: 'requests.send',
                  args: { data: '{{ $event.data }}' },
                },
              ],
            },
            pages: { signup: { path: '/', on: { submit: 'handlers.send' }, body } },
          },
          {
            ...options,
            router: createMemoryRouter(),
            requests: { send: { run: ({ data }: JsonObject) => sent.push(data as JsonObject) } },
          },
        );
  runtime.start();
  return { form: shownForm(runtime), sent, issues };
}

describe('a rule with a wrong value', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe.each([
    ['page', 'a pattern that is no regular expression', 'pattern', '[a-', '[a-z]'],
    ['page', 'an unknown format', 'format', 'phone', 'email'],
    ['app', 'a pattern that is no regular expression', 'pattern', '[a-', '[a-z]'],
    ['app', 'an unknown format', 'format', 'phone', 'email'],
  ] as const)('in a running %s: %s', (kind, _name, rule, wrongValue, rightValue) => {
    it('stops no submit while the optional input is empty', () => {
      const { form, sent, issues } = open(kind, { [rule]: wrongValue });

      form.type('name', 'Ada');
      form.submit();

      expect(form.messages('code')).toEqual([]);
      expect(sent).toEqual([{ rule: null, code: null, name: 'Ada' }]);
      expect(issues).toEqual([]);
      expect(console.error).not.toHaveBeenCalled();
    });

    it('gives the input a message for a typed value, and the user can empty the input', () => {
      const { form, sent, issues } = open(kind, { [rule]: wrongValue });

      for (const text of ['a', 'an', 'ann@example.com']) {
        form.type('code', text);
        form.submit();
      }

      expect(form.messages('code')).toEqual([MESSAGE]);
      expect(sent).toEqual([]);
      // The host and the console get the reason one time, and not for each typed character.
      expect(issues.map(({ code, uid }) => `${code} ${uid}`)).toEqual(['WIDGET_ERROR code']);
      expect(console.error).toHaveBeenCalledTimes(1);

      form.type('code', '');
      form.submit();

      expect(form.messages('code')).toEqual([]);
      expect(sent).toEqual([{ rule: null, code: null, name: null }]);
    });

    it('has the same message for a value that the form computes, until it is right', () => {
      const { form, sent } = open(kind, { [rule]: '{{ $form.rule }}' });

      form.type('code', 'ann@example.com');
      form.type('rule', wrongValue);
      form.submit();

      expect(form.messages('code')).toEqual([MESSAGE]);
      expect(sent).toEqual([]);

      form.type('rule', rightValue);
      form.submit();

      expect(form.messages('code')).toEqual([]);
      expect(sent).toEqual([{ rule: rightValue, code: 'ann@example.com', name: null }]);
    });
  });

  it.each(['page', 'app'] as const)(
    'starts the %s when the host names the rule as a regular expression',
    (kind) => {
      const validators = { string: { regularExpressions: ['pattern'] } };
      const { form, sent, issues } = open(kind, { pattern: '[a-' }, validators);

      form.type('name', 'Ada');
      form.submit();

      expect(sent).toEqual([{ rule: null, code: null, name: 'Ada' }]);
      expect(issues.map(({ code, severity }) => `${severity} ${code}`)).toEqual([
        'warning INVALID_VALUE',
      ]);
    },
  );
});
