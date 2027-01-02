import { afterEach, describe, expect, it } from 'vitest';
import { configureMessages } from '@golemui/gui-components';
import { repeaterButtonAriaLabel, repeaterIndexSuffix } from './repeater';

describe('repeaterIndexSuffix', () => {
  it('returns an empty string for a uid outside a repeater', () => {
    expect(repeaterIndexSuffix('tabs')).toBe('');
  });

  it('returns the single row index of a uid inside a repeater', () => {
    expect(repeaterIndexSuffix('tabs[0]')).toBe('[0]');
  });

  it('returns the full index chain of a uid inside nested repeaters', () => {
    expect(repeaterIndexSuffix('tabs[2][1]')).toBe('[2][1]');
  });

  it('ignores an index that is not at the end of the uid', () => {
    expect(repeaterIndexSuffix('tabs[2]main')).toBe('');
  });
});

describe('repeaterButtonAriaLabel', () => {
  afterEach(() => configureMessages(null));

  it('names a button whose label has no text', () => {
    expect(repeaterButtonAriaLabel('', 'remove')).toBe('Remove');
    expect(repeaterButtonAriaLabel(' ', 'add')).toBe('Add');
  });

  it('names a button whose label is a boolean, which React does not draw', () => {
    expect(repeaterButtonAriaLabel(false, 'remove')).toBe('Remove');
    expect(repeaterButtonAriaLabel(true, 'add')).toBe('Add');
  });

  it('takes the name from the translate function', () => {
    const spanish: Record<string, string> = { add: 'Agregar', remove: 'Quitar' };
    configureMessages((key) => spanish[key]);

    expect(repeaterButtonAriaLabel('', 'add')).toBe('Agregar');
    expect(repeaterButtonAriaLabel('', 'remove')).toBe('Quitar');
  });

  it('gives no name to a button that shows its own label or the default one', () => {
    expect(repeaterButtonAriaLabel('Remove line', 'remove')).toBeUndefined();
    expect(repeaterButtonAriaLabel(undefined, 'remove')).toBeUndefined();
    expect(repeaterButtonAriaLabel(null, 'remove')).toBeUndefined();
  });
});
