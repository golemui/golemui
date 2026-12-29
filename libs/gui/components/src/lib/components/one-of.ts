import type { Option, OptionInput, OptionValue } from '../types.js';

/** The fields that map an object's properties to an option's label and value. */
export type OptionFields = {
  labelField?: string;
  valueField?: string;
};

/**
 * Checks whether a value is a fully compliant Option (with label and value fields)
 */
const isOption = (opt: unknown): opt is Option =>
  opt !== null &&
  typeof opt === 'object' &&
  Object.prototype.hasOwnProperty.call(opt, 'label') &&
  Object.prototype.hasOwnProperty.call(opt, 'value');

/**
 * Checks whether a value is a valid option value
 */
export function isOptionValue(value: unknown): value is OptionValue {
  const t = typeof value;
  return t === 'string' || t === 'number';
}

/**
 * Whether an option holds `value`. The `value` attribute always gives a string, so a string also
 * matches the number option written the same: `"2"` matches `2`.
 */
function isOptionValueOf(option: OptionValue, value: unknown): boolean {
  return option === value || (typeof option === 'number' && String(option) === value);
}

/**
 * Makes the function that says whether an option holds the value of a control. A text matches the
 * number option written the same only when no option holds exactly this text.
 *
 * @param options - The options of the control.
 * @returns A function from the value of an option and the value of the control to the answer.
 */
export function createOptionMatcher(
  options: readonly { value: OptionValue }[],
): (option: OptionValue, value: unknown) => boolean {
  const optionValues = new Set<unknown>(options.map((option) => option.value));
  return (option, value) =>
    optionValues.has(value) ? option === value : isOptionValueOf(option, value);
}

/**
 * Finds the value of an option from its text, such as the `value` attribute of a native option. It
 * gives the first match, so it cannot tell `1` from `'1'`, or one object from another.
 *
 * @param value - The text to look for.
 * @param options - The options to look in.
 * @returns The value of the first option with this text, or `undefined`.
 */
export function inferOptionValue(value: string, options: Option[]): OptionValue {
  // JSON can give an option the value `null`, which the types do not allow.
  return options.find((op) => String(op.value) === value)?.value as OptionValue;
}

/**
 * Returns an array of normalized Options
 */
export const updateOptions = (opts: OptionInput[], props: OptionFields): Option[] => {
  if (Array.isArray(opts) && opts.length > 0) {
    // `labelField` and `valueField` win over the objects' own `label` and `value` keys.
    if (!props.labelField && !props.valueField && isOption(opts[0])) {
      // Already normalized. A copy, because a pick reads the option by its position on the screen,
      // and the host can change its own array after that.
      return [...(opts as Option[])];
    } else if (isOptionValue(opts[0])) {
      return (opts as unknown as OptionValue[]).map((opt) => ({
        label: opt.toString(),
        value: opt,
      }));
    } else if (isProtoOption(opts[0], props)) {
      const optionMapper = createOptionMapper(opts[0], props);
      return opts.map(optionMapper);
    } else {
      throw new Error('Invalid option shape');
    }
  }

  return [];
};

/** Checks if an object can be converted into an actual Option */
export const isProtoOption = (
  opt: unknown,
  { labelField, valueField }: OptionFields,
): opt is Record<string, unknown> => {
  if (opt === null || typeof opt !== 'object') {
    return false;
  }
  const obj = opt as Record<string, unknown>;

  const hasLabel = labelField ? Object.prototype.hasOwnProperty.call(obj, labelField) : false;
  const hasValue = valueField ? Object.prototype.hasOwnProperty.call(obj, valueField) : false;

  if (labelField && !hasLabel) {
    // labelField is provided but hasLabel is false → invalid
    return false;
  } else if (valueField && !hasValue) {
    // valueField is provided but hasValue is false → invalid
    return false;
  }
  return true;
};

/** Returns a mapper function that converts objects into { label, value } */
export function createOptionMapper(opt: unknown, { labelField, valueField }: OptionFields) {
  if (opt === null || typeof opt !== 'object') {
    throw new Error('Provided value is not an object');
  }

  const obj = opt as Record<string, unknown>;

  // Resolve fields: only keep those that exist on the object. A field that is not set reads the
  // `label` or `value` key, as the dropdown does.
  const ownField = (field: string) =>
    Object.prototype.hasOwnProperty.call(obj, field) ? field : undefined;
  const resolvedLabelField = ownField(labelField || 'label');
  const resolvedValueField = ownField(valueField || 'value');

  if (!resolvedLabelField && !resolvedValueField) {
    throw new Error('Neither labelField nor valueField exists on the object');
  }

  // Return the mapping function
  return (item: unknown): Option => {
    if (item === null || typeof item !== 'object') {
      throw new Error('Item is not an object');
    }
    const o = item as Record<string, unknown>;
    return {
      label: resolvedLabelField ? (o[resolvedLabelField] as string) : '',
      value: resolvedValueField ? (o[resolvedValueField] as string) : '',
    };
  };
}
