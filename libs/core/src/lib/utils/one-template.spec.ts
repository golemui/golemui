import { describe, expect, it } from 'vitest';
import { isOneTemplate } from './one-template';

describe('isOneTemplate', () => {
  it.each([
    '{{ $form.count }}',
    '{{$form.count}}',
    '{{}}',
    '{{   }}',
    '{{ { a: { b: 1 } } }}',
    '{{\n  $form.count\n}}',
    // The first `}}` is the end, so the expression is `{`.
    '{{{}}',
  ])('is true for %j', (text) => {
    expect(isOneTemplate(text)).toBe(true);
  });

  it.each([
    '',
    'a plain text',
    ' {{ $form.count }}',
    '{{ $form.count }} ',
    '{{ $form.count }}\n',
    'Rows: {{ $form.count }}',
    '{{ $form.a }}{{ $form.b }}',
    // The first `}}` ends the expression, and one `}` follows it.
    '{{ {a: 1}}}',
    '{{}}}',
    '{{ $form.count',
    '{{ $form.count }',
    '$form.count }}',
    '{{',
    '}}',
    '{{}',
    '{}}',
    '{',
  ])('is false for %j', (text) => {
    expect(isOneTemplate(text)).toBe(false);
  });
});
