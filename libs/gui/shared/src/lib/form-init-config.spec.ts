import { describe, expect, it } from 'vitest';
import type { GuiFormInitConfig } from './form-init-config';

// A type check of the specs reads this constant, so a config type without the key fails it.
const configWithScopeNames: GuiFormInitConfig = {
  formDef: { form: [] },
  meta: { user: { name: 'Ada' } },
  metaScopeRoots: ['user'],
};

describe('GuiFormInitConfig', () => {
  it('accepts the names of metaScopeRoots', () => {
    expect(configWithScopeNames.metaScopeRoots).toEqual(['user']);
  });
});
