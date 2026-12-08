import { describe, expect, it } from 'vitest';
import { type SET_LANGUAGE } from '../actions';
import { createInitialState } from '../model';
import { setLanguage } from './set-language';

const setLanguageAction = (lang: string): SET_LANGUAGE => ({
  type: 'SET_LANGUAGE',
  payload: { lang },
});

describe('setLanguage', () => {
  it('sets the language of the action', () => {
    const next = setLanguage(createInitialState('en-US'), setLanguageAction('es-ES'));

    expect(next.lang).toBe('es-ES');
  });

  it('counts each action, also an action with the language that the form has already', () => {
    const initial = createInitialState('en-US');
    const first = setLanguage(initial, setLanguageAction('es-ES'));
    const second = setLanguage(first, setLanguageAction('es-ES'));

    expect(initial.setLanguageCount).toBe(0);
    expect(first.setLanguageCount).toBe(1);
    expect(second.setLanguageCount).toBe(2);
  });
});
