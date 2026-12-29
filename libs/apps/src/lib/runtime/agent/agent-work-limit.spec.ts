import { describe, expect, it } from 'vitest';
import { agentDocument } from '../fixtures/agent-app.js';
import { type Json, text } from '../testing/widgets.js';
import { put, runAgentApp } from './agent.spec.utils.js';

/** Longer than each moment in which a widget can answer to a change. */
const later = <Value>(value: Value) =>
  new Promise<Value>((resolve) => {
    setTimeout(() => resolve(value), 5);
  });

describe('the limit of the work with no person', () => {
  it('counts a dialog that a batch closes as closed by the app', async () => {
    const document: Json = structuredClone(agentDocument);
    // With an `id` the run waits at each dialog.
    document.handlers.openAbout = Array.from({ length: 25 }, (_item, index) => ({
      effect: 'openDialog',
      id: `answer${index}`,
      dialog: 'dialogs.confirmDelete',
      context: { id: '1' },
    }));
    const { send, page, dialog, issues, runtime } = runAgentApp({
      document,
      answer: () => later(true),
    });
    page.send('about', 'click');

    let closed = 0;
    while (dialog.view() !== undefined && closed < 30) {
      closed += 1;
      await send(put('dialogs.confirmDelete', text(`note_${closed}`, 'Read this')));
      await runtime.idle();
    }

    expect(closed).toBe(20);
    expect(issues.map(({ code }) => code)).toContain('TOO_MUCH_WORK');
  });
});
