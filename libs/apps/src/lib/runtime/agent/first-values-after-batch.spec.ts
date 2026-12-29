import { describe, expect, it } from 'vitest';
import { button, input, type Json, text } from '../testing/widgets.js';
import { codesOf, dataOf, replace, runAgentApp, type AgentApp } from './agent.spec.utils.js';

const SAVE = button('save', { on: { click: 'handlers.save' } });
const NEW_VALUES = replace('/pages/home/data', { name: 'second' });

/** Opens a page with first values and the given widgets beside its input. */
function openHome(body: Json[], answer = true): AgentApp {
  return runAgentApp({
    document: {
      formatVersion: 1,
      start: 'pages.home',
      handlers: {
        save: [
          { effect: 'request', request: 'requests.save', args: { name: '{{ $event.data.name }}' } },
        ],
      },
      pages: {
        home: { path: '/', data: { name: 'first' }, body: [input('name'), ...body] },
        other: { path: '/other', body: [text('a', 'a')] },
      },
    },
    requests: { save: {} },
    answer,
  });
}

async function visitAgain({ core, runtime }: AgentApp): Promise<void> {
  await core.parts.routes.navigate('other', {});
  await core.parts.routes.navigate('home', {});
  await runtime.idle();
}

describe('a batch that changes the first values of the open page', () => {
  it('changes no input, and the next visit reads the new values', async () => {
    const app = openHome([]);

    expect(codesOf(await app.send(NEW_VALUES))).toBe('applied');
    expect(app.questions).toEqual([]);
    expect(dataOf(app.runtime)).toEqual({ name: 'first' });

    await visitAgain(app);
    expect(dataOf(app.runtime)).toEqual({ name: 'second' });
  });

  it('asks the host when a click can send the values', async () => {
    const app = openHome([SAVE]);

    expect(codesOf(await app.send(NEW_VALUES))).toBe('applied');
    expect(app.questions.map(({ reasons }) => reasons)).toEqual([
      [expect.objectContaining({ kind: 'request', page: 'pages.home', requests: ['save'] })],
    ]);
  });

  it('keeps the old values when the host says no', async () => {
    const app = openHome([SAVE], false);

    expect(codesOf(await app.send(NEW_VALUES))).toEqual(['CHANGE_NOT_APPROVED']);

    await visitAgain(app);
    expect(dataOf(app.runtime)).toEqual({ name: 'first' });
  });
});
