import { describe, expect, it } from 'vitest';
import { saysFailure } from './says-failure.js';

const isShownFor = (condition: string) =>
  saysFailure(
    { definition: { include: { when: condition } }, props: { text: 'No orders' } },
    { id: 'orders', message: 'Server down' },
  );

describe('saysFailure', () => {
  it.each([
    "$sources.orders.status === 'error'",
    '$sources.orders.status == "error"',
    "$sources?.orders?.status === 'error'",
    "$sources['orders'].status === 'error'",
    "$sources.orders['status'] === 'error'",
    '!!$sources.orders.error',
    '!!$sources.orders.error?.message',
    "!!$sources.orders['error']",
    "$sources.orders.error.code === 'NOT_FOUND'",
    "$sources.orders.error?.code == 'NOT_FOUND'",
    '$sources.orders.error !== undefined',
    '$sources.orders.error != null',
    "($sources.orders.status === 'error') && !$sources.orders.data",
    "$sources.orders.error && $app.tab === 'orders' && $app.isOpen",
    "$sources.orders.status === 'error' && ($app.tab === 'orders' || $app.isOpen)",
    "$sources.stock.status === 'error' || $sources.orders.status === 'error'",
  ])('is true for a widget with the condition %s', (condition) => {
    expect(isShownFor(condition)).toBe(true);
  });

  it.each([
    "$sources.orders.status !== 'loading'",
    "$sources.orders.status !== 'ready'",
    "$sources.orders.status !== 'error'",
    "$sources.orders.status === 'ready' || $sources.orders.status === 'error'",
    '$app.isOpen || !!$sources.orders.error',
    '!$sources.orders.error',
    '!($sources.orders.error && $app.isOpen)',
    '$sources.orders.error === undefined',
    '$sources.orders.error?.code === undefined',
    '$sources.orders.error?.code == null',
    '!!($sources.orders.error ? $app.saved : $sources.orders.data).length',
    '!![$sources.orders.error].length',
    '$sources.orders.error !== null',
    "$sources.stock.status === 'error'",
    "$app.orders.status === 'error'",
    "$app.level === 'error'",
    "$sources[$app.id].status === 'error'",
    "'orders'.length === 'error'",
    '$sources.orders.error ? $app.isOpen : true',
    "$fn.isOpen($sources.orders.status === 'error')",
    '$app.isOpen',
  ])('is false for a widget with the condition %s', (condition) => {
    expect(isShownFor(condition)).toBe(false);
  });

  describe('for a text', () => {
    const readsMessage = 'No orders: {{ $sources.orders.error.message }}';
    const isShownIn = (template: unknown, text: unknown, message?: string) =>
      saysFailure(
        { definition: { props: { text: template } }, props: { text } },
        { id: 'orders', message },
      );

    it('is true with the message of the error', () => {
      expect(isShownIn(readsMessage, 'No orders: Server down', 'Server down')).toBe(true);
    });

    it.each([
      ['a text that does not read the error', 'Notes', 'Notes', 'No'],
      ['the error of another source', '{{ $sources.stock.error.message }}', 'Down', 'Down'],
      ['another text at the error', "{{ $sources.orders.error ? 'A' : 'B' }}", 'A', 'Down'],
      ['a `{{` with no end', '{{ $sources.orders.error', '{{ $sources.orders.error', 'error'],
      ['an error with no message', readsMessage, 'No orders: ', undefined],
      ['a message of spaces', readsMessage, 'No orders:  ', ' '],
      ['a prop that is no text', [readsMessage], ['Server down'], 'Server down'],
    ])('is false for %s', (_name, template, text, message) => {
      expect(isShownIn(template, text, message)).toBe(false);
    });
  });
});
