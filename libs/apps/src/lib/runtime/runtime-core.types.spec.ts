import { copyOnWriteSet } from '@golemui/core/internals';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { AppDocument, AppDraftLeave, HandlerStep, TemplateValue } from '../../index.js';
import type { JsonObject, JsonValue } from '../format/json-value.js';
import type { AppHostEvent } from './app-host-event.js';
import type { PartFactories } from './create-app-runtime.js';
import { dialogsApp } from './fixtures/dialogs-app.js';
import { handlersApp } from './fixtures/handlers-app.js';
import { routesApp } from './fixtures/routes-app.js';
import { sourcesApp } from './fixtures/sources-app.js';
import { jsonCopyOf } from './json-copy.js';
import type {
  Cause,
  OpenDialog,
  RouteState,
  RuntimeCore,
  SourceState,
  StepFailure,
} from './runtime-core.js';
import type { Surface } from './surface/surface.js';
import { refusal, runApp } from './testing/run-app.js';

// Each part here is short and leaves out most of its rules. It shows that a part can be written
// with only the types of the runtime: this file has no cast and no `any`.

const idOf = (reference: string) => reference.slice(reference.indexOf('.') + 1);

function jsonOf(value: unknown): JsonValue {
  const copy = jsonCopyOf(value, 'leaveOut');
  return copy.ok ? copy.value : null;
}

function jsonObjectOf(value: unknown): JsonObject {
  const copy = jsonOf(value);
  return typeof copy === 'object' && copy !== null && !Array.isArray(copy) ? copy : {};
}

function textsOf(values: JsonObject): { [name: string]: string } {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)]));
}

function isStepFailure(reason: unknown): reason is StepFailure {
  return typeof reason === 'object' && reason !== null && 'kind' in reason;
}

const sources: PartFactories['sources'] = (core) => {
  const loading = new Set<string>();

  async function request(
    id: string,
    args: JsonObject,
    { caller }: Cause,
  ): Promise<JsonValue | undefined> {
    const known = core.options.requests.get(id);
    const end = core.busy();
    try {
      if (known === undefined || !known.callers.has(caller)) {
        throw new Error('Not allowed');
      }
      const answer = await known.run(args, { signal: core.disposed, caller, userGesture: true });
      return answer === undefined ? undefined : jsonOf(answer);
    } catch (reason) {
      const { message, fields } = jsonObjectOf(reason);
      const failure: StepFailure = {
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: {
          message: typeof message === 'string' ? message : 'It failed.',
          fields: Object.fromEntries(
            Object.entries(jsonObjectOf(fields)).map(([path, text]) => [path, String(text)]),
          ),
        },
      };
      core.report({
        code: 'REQUEST_FAILED',
        severity: 'error',
        message: `The request "${id}" failed.`,
      });
      throw failure;
    } finally {
      end();
    }
  }

  async function reload(sourceId: string, cause: Cause): Promise<void> {
    const { document, app, route } = core.getState();
    const source = document.sources?.[sourceId];
    if (source === undefined) {
      return;
    }
    const write = (record: SourceState) =>
      core.update((state) => ({ ...state, sources: { ...state.sources, [sourceId]: record } }));
    write({ status: 'loading' });
    try {
      const args = jsonObjectOf(core.evaluate(source.args ?? {}, { $app: app, $route: route }));
      write({ status: 'ready', data: await request(idOf(source.request), args, cause) });
    } catch (reason) {
      write({ status: 'error', ...(isStepFailure(reason) ? { error: reason.error } : {}) });
    }
  }

  return {
    recordsFor: (state) => state.sources,
    startedByAgent: () => undefined,
    loadWhatIsNeeded() {
      const { document, page } = core.getState();
      for (const reference of document.pages[page.id].uses ?? []) {
        const id = idOf(reference);
        if (document.sources?.[id].auto === true && !loading.has(id)) {
          loading.add(id);
          void reload(id, { caller: 'user', by: 'source' });
        }
      }
    },
    reload,
    request,
    refresh(requestIds, cause) {
      const { document } = core.getState();
      for (const [id, source] of Object.entries(document.sources ?? {})) {
        if (requestIds.includes(idOf(source.request))) {
          void reload(id, cause);
        }
      }
    },
  };
};

const handlers: PartFactories['handlers'] = (core) => {
  /** Both kinds of start have data. Only an event of a widget has more. */
  type StartEvent = Pick<AppHostEvent, 'data' | 'row' | 'detail'>;
  type Run = { surface: Surface; event: StartEvent; cause: Cause; $results: JsonObject };

  async function runStep(
    step: HandlerStep,
    run: Run,
    $error?: StepFailure['error'],
  ): Promise<unknown> {
    const { surface, event, cause, $results } = run;
    const compute = (value: TemplateValue) =>
      core.evaluate(value, { $app: core.getState().app, $event: event, $results, $error });
    const { dialogs, routes, sources: loads } = core.parts;
    switch (step.effect) {
      case 'request': {
        const requestId = idOf(step.request);
        const answer = await loads.request(
          requestId,
          jsonObjectOf(compute(step.args ?? {})),
          cause,
        );
        routes.requestSucceeded(surface, requestId, event.data);
        return answer;
      }
      case 'reload':
        return loads.reload(idOf(step.source), cause);
      case 'navigate':
        return routes.navigate(idOf(step.page), {
          params: jsonObjectOf(compute(step.params ?? {})),
          query: jsonObjectOf(compute(step.query ?? {})),
          replace: step.replace,
        });
      case 'set': {
        const value = jsonOf(compute(step.value));
        core.update((state) => ({
          ...state,
          app: copyOnWriteSet(state.app, idOf(step.path), value),
        }));
        return undefined;
      }
      case 'validate':
        return surface.validate();
      case 'formData':
        return surface.setData({ [step.path]: jsonOf(compute(step.value)) });
      case 'formErrors': {
        const issues = Object.entries(jsonObjectOf(compute(step.issues)));
        return surface.setErrors(
          Object.fromEntries(
            issues.map(([path, text]) => [path, text === null ? null : String(text)]),
          ),
          event.data,
        );
      }
      case 'formProp':
        return surface.setProp(step.uid, step.prop, jsonOf(compute(step.value)), event.row);
      case 'toast':
        return core.showToast({ level: step.level, text: String(compute(step.text)) });
      case 'openDialog':
        return dialogs.open(idOf(step.dialog), surface, {
          context: jsonObjectOf(compute(step.context ?? {})),
          data: jsonObjectOf(compute(step.data ?? {})),
        });
      case 'closeDialog':
        return dialogs.close(jsonOf(compute(step.result ?? null)));
      case 'emit':
        return core.callHost(() =>
          core.options.callbacks.onEvent?.({
            name: step.name,
            data: surface.data(),
            payload: jsonObjectOf(compute(step.context ?? {})),
          }),
        );
    }
  }

  async function runSteps(steps: readonly HandlerStep[], run: Run, $error?: StepFailure['error']) {
    for (const step of steps) {
      try {
        const result = await runStep(step, run, $error);
        if (step.id !== undefined) {
          run.$results[step.id] = jsonOf(result);
        }
      } catch (reason) {
        if (step.onError === undefined || !isStepFailure(reason)) {
          core.showFailedStep();
        } else {
          await runSteps(step.onError, run, reason.error);
        }
        return;
      }
    }
  }

  function start(surface: Surface, id: string, event: StartEvent, cause: Cause): void {
    const steps = core.getState().document.handlers?.[id] ?? [];
    void runSteps(steps, { surface, event, cause, $results: {} });
  }

  return {
    startFromEvent: start,
    startFromSubmit: (surface, id, cause) => start(surface, id, { data: surface.data() }, cause),
    noteUserAction: () => undefined,
    openRuns: () => [],
  };
};

const dialogs: PartFactories['dialogs'] = (core) => {
  let answer: ((result: JsonValue) => void) | undefined;
  return {
    open(dialogId, { key, id }, { context = {}, data }) {
      const dialog: OpenDialog = {
        key: core.newSurfaceKey(dialogId),
        id: dialogId,
        context,
        ...(data === undefined ? {} : { data }),
        opener: { key, id },
      };
      core.update((state) => ({ ...state, dialog }));
      return new Promise((resolve) => {
        answer = resolve;
      });
    },
    close(result = null) {
      core.update((state) => ({ ...state, dialog: null }));
      answer?.(result);
    },
    drop: () => answer?.(null),
  };
};

const routes: PartFactories['routes'] = (core) => {
  let endListener: (() => void) | undefined;
  let waiting: (() => void) | undefined;

  /** The page on the screen, and what it does with unsaved changes. */
  function draftNow(): { surface: Surface | undefined; leave: AppDraftLeave | undefined } {
    const { document, page } = core.getState();
    return { surface: core.surface(page.key), leave: document.pages[page.id].draft?.leave };
  }

  function show(route: RouteState): void {
    const page = { key: core.newSurfaceKey(route.page), id: route.page };
    core.update((state) => ({ ...state, route, page }));
  }

  /** Finds a page by its complete path. */
  function pageOfAddress(document: AppDocument): RouteState {
    const address = core.options.router?.location();
    const found = Object.keys(document.pages).find((id) => document.pages[id].path === address);
    return { page: found ?? idOf(document.start), params: {}, query: {} };
  }

  return {
    first: pageOfAddress,
    start() {
      endListener = core.options.router?.subscribe(() =>
        show(pageOfAddress(core.getState().document)),
      );
    },
    stop: () => endListener?.(),
    formsChanged: () => undefined,
    keptTexts: () => [],
    followDocument: ({ page, route, leaveQuestion }) => ({ page, route, leaveQuestion }),
    opensOtherPage: () => false,
    openAddress: () => false,
    hrefOf: (address) => address,
    async navigate(pageId, { params = {}, query = {} }) {
      const { surface, leave } = draftNow();
      if (leave === 'confirm' && surface?.hasUnsavedChanges() === true) {
        core.update((state) => ({ ...state, leaveQuestion: { page: state.page.id } }));
        await new Promise<void>((resolve) => {
          waiting = resolve;
        });
      }
      show({ page: pageId, params: textsOf(params), query: textsOf(query) });
      return true;
    },
    answerLeave() {
      core.update((state) => ({ ...state, leaveQuestion: null }));
      waiting?.();
    },
    requestSucceeded(surface, requestId, data) {
      if (core.options.requests.get(requestId)?.readOnly !== true) {
        surface.markSaved(data);
      }
    },
  };
};

const parts = { sources, handlers, dialogs, routes };

describe('the interfaces of the parts', () => {
  it('have the types of the factories', () => {
    expectTypeOf(parts).toExtend<PartFactories>();
    expectTypeOf<Parameters<PartFactories['sources']>>().toEqualTypeOf<[core: RuntimeCore]>();
  });

  it('are enough to load a source', async () => {
    const { page, runtime, calls } = runApp(sourcesApp(), {
      parts,
      answers: { 'orders.list': [[{ id: 1 }], [{ id: 2 }]], 'stock.list': [[1, 2]] },
      requests: {
        'orders.list': { readOnly: true },
        'stock.list': { readOnly: true },
        'orders.get': { readOnly: true },
        'orders.add': {},
      },
    });
    expect(page.widget('status').props.value).toBe('loading');

    await runtime.idle();
    page.send('count', 'click');
    runtime.refresh(['orders.list']);
    await runtime.idle();

    expect(calls.map(({ request, args }) => [request, args])).toEqual([
      ['orders.list', { status: 'open' }],
      ['stock.list', {}],
      ['orders.list', { status: 'open' }],
    ]);
    expect(page.widget('rows').props.value).toEqual([{ id: 2 }]);
    expect(page.widget('stock').props.value).toBe(2);
  });

  it('are enough to run the steps of a handler', async () => {
    const { page, toasts, events, calls } = runApp(handlersApp(), {
      parts,
      answers: { 'orders.save': [refusal({ fields: { title: 'Taken' } }), { id: 7 }] },
      requests: { 'prices.get': {}, 'customers.open': {} },
    });

    page.send('defaults', 'click');
    page.submit();
    await vi.waitFor(() => expect(page.messages('title')).toEqual(['Taken']));
    page.type('title', 'Pens');
    page.submit();
    await vi.waitFor(() => expect(toasts).toHaveLength(1));

    expect(calls.map(({ args }) => args)).toEqual([
      { order: { title: 'New order', lines: null } },
      { order: { title: 'Pens', lines: null } },
    ]);
    expect(events).toMatchObject([{ name: 'defaultsUsed', payload: { currency: 'EUR' } }]);
    expect(page.widget('saved').props.value).toBe(7);
    expect(toasts).toEqual([{ level: 'success', text: 'Order 7 is saved' }]);
  });

  it('are enough to open a dialog and to read its result', async () => {
    const { page, dialog, runtime } = runApp(dialogsApp(), { parts });
    page.type('name', 'Ada');

    page.send('rename', 'click');
    expect(dialog.view().title).toBe('Rename Ada');
    dialog.type('name', 'Linus');
    dialog.send('ok', 'click');

    expect(runtime.view.surfaces()).toHaveLength(1);
    await vi.waitFor(() => expect(runtime.getAppValues()).toEqual({ answer: { name: 'Linus' } }));
  });

  it('are enough to ask about unsaved changes', async () => {
    const { page, core, runtime } = runApp(routesApp(), {
      parts,
      requests: { 'customers.get': { readOnly: true }, 'customers.update': {} },
    });
    page.send('open', 'click');
    core.update((state) => ({ ...state, sources: { customer: { status: 'ready', data: {} } } }));
    page.type('name', 'Ada');

    page.send('list', 'click');
    expect(runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    runtime.view.answerLeave('leave');

    expect(runtime.view.leaveQuestion()).toBeNull();
    await vi.waitFor(() => expect(page.view().id).toBe('customers'));
  });
});
