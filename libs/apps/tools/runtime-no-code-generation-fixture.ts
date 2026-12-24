/**
 * Runs one page body and one app with the exports of `@golemui/apps/runtime`, and prints what they
 * show and send as JSON. `runtime/no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function` throw
 * an EvalError, as in a runtime that forbids them. The process also has no browser.
 */
import { dialogsApp } from '../src/lib/runtime/fixtures/dialogs-app';
import { showForm } from '../src/lib/runtime/testing/show-form';
import { CATALOG, validator } from '../src/lib/runtime/testing/spec-catalog';
import { button, input, repeater, text } from '../src/lib/runtime/testing/widgets';
import {
  createAppRuntime,
  createHistoryRouter,
  createMemoryRouter,
  createPageRuntime,
} from '../src/runtime';

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

async function sentByPage(): Promise<unknown[]> {
  const sent: unknown[] = [];
  const page = createPageRuntime(
    [
      input('name', { validator: { type: 'string', required: true } }),
      input('at', { type: 'dateTimePicker' }),
      repeater('lines', [
        input('lines.items.price', { include: { when: '$index > 0' } }),
        text('double', '{{ $item.price * 2 }}'),
      ]),
      button('send', { actionType: 'submit' }),
    ],
    {
      catalog: CATALOG,
      name: 'page',
      validator,
      data: { at: '2026-01-01T09:00:00Z', lines: [{ price: 1 }, { price: 2 }] },
      onSubmit: (data) => {
        sent.push(data);
      },
    },
  );
  page.start();
  const form = showForm(page.view);
  form.submit();
  form.type('name', 'Ada');
  form.submit();
  await page.idle();
  return [...sent, form.widget('double[1]').props.value];
}

function shownByApp(): unknown[] {
  // This process has no history. The call only runs the code that creates the router.
  createHistoryRouter({ basePath: '/crm' });
  const app = createAppRuntime(dialogsApp(), {
    catalog: CATALOG,
    router: createMemoryRouter('/customer'),
  });
  app.start();
  const form = showForm(app.view);
  form.type('name', 'Ada');
  return [app.view.documentTitle(), form.widget('hello').props.value, app.getData()];
}

async function main(): Promise<void> {
  console.log(
    JSON.stringify({
      codeGenerationBlocked: isCodeGenerationBlocked(),
      globalNamesOfBrowser: ['document', 'window', 'history', 'location'].filter(
        (name) => name in globalThis,
      ),
      page: await sentByPage(),
      app: shownByApp(),
    }),
  );
}

void main();
