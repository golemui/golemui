import { describe, expect, it } from 'vitest';
import type { GuiFormInitConfig } from './form-init-config';

// The vitest type check (`typecheck.include` in vite.config.ts) reads this file, so a config type
// without the key fails the run.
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
