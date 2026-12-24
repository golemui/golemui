import type { AppCatalog } from '@golemui/apps';
import type { ValidatorFn } from '@golemui/core';
import { initValidators } from '@golemui/gui-validators';
import { guiCatalog } from '../catalog/gui-catalog.generated.js';

type GuiDefaults = { catalog: AppCatalog; validator: ValidatorFn<any> };

let defaultValidator: ValidatorFn<any> | undefined;

/**
 * Adds the catalog and the validator of GolemUI to the options of a runtime. An option with the
 * value `undefined` counts as missing.
 *
 * @param options - The options of the host. The object does not change.
 * @returns A copy of the options with the two defaults.
 */
export function withGuiDefaults<Options extends Partial<GuiDefaults>>(
  options: Options,
): Options & GuiDefaults {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    // A host with no TypeScript can forget the options. The runtime reports it.
    return options as Options & GuiDefaults;
  }
  // At the first call and not at the import, so an import alone costs no time.
  const validator = options.validator ?? (defaultValidator ??= initValidators());
  // With the prototype, because the callbacks of a class instance are methods of its prototype. The
  // properties are defined and not set, because a class can have a getter with the same name.
  return Object.create(Object.getPrototypeOf(options), {
    ...Object.getOwnPropertyDescriptors(options),
    catalog: { value: options.catalog ?? guiCatalog, enumerable: true },
    validator: { value: validator, enumerable: true },
  });
}
