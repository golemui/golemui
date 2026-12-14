import { isOneTemplate } from './one-template';

describe('isOneTemplate', () => {
  it('accepts a text that is one `{{ }}` from its first to its last character', () => {
    expect(isOneTemplate('{{ $error.fields }}')).toBe(true);
    expect(isOneTemplate('{{$form.a}}')).toBe(true);
    expect(isOneTemplate('{{}}')).toBe(true);
  });

  it('rejects a text with characters before or after the `{{ }}`', () => {
    expect(isOneTemplate('Total: {{ $form.total }}')).toBe(false);
    expect(isOneTemplate('{{ $form.total }} EUR')).toBe(false);
    expect(isOneTemplate(' {{ $form.total }}')).toBe(false);
    expect(isOneTemplate('{{ $form.total }} ')).toBe(false);
  });

  it('rejects a text with two `{{ }}`, because the first `}}` is not the end', () => {
    expect(isOneTemplate('{{ $form.a }}{{ $form.b }}')).toBe(false);
    expect(isOneTemplate('{{ $form.a }} {{ $form.b }}')).toBe(false);
  });

  it('rejects a text with no `{{ }}` and a `{{` that does not end', () => {
    expect(isOneTemplate('required')).toBe(false);
    expect(isOneTemplate('')).toBe(false);
    expect(isOneTemplate('{{ $form.a')).toBe(false);
    expect(isOneTemplate('{{')).toBe(false);
    expect(isOneTemplate('{{}')).toBe(false);
    expect(isOneTemplate('$form.a }}')).toBe(false);
  });
});
