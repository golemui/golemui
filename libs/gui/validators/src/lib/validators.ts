import {
  type I18nTranslator,
  isStandardValidateSuccess,
  type Localizable,
  standardValidate,
  type ValidatorFn,
} from '@golemui/core';
import { filterTap } from '@golemui/core/internals';
import { type StandardSchemaV1 } from '@standard-schema/spec';
import { iso } from 'zod';
import {
  any,
  array,
  boolean,
  email,
  hostname,
  int,
  ipv4,
  ipv6,
  length,
  maximum,
  maxLength,
  minimum,
  minLength,
  number,
  optional,
  refine,
  regex,
  string,
  superRefine,
  url,
  uuid,
  type ZodMiniOptional,
  type ZodMiniType,
} from 'zod/mini';

// --------------------------------
//
// Types
//
// --------------------------------

/**
 * The keys that each validator has. `undefined`, `null` and an empty text are no value. An optional
 * input with no value is valid, and no other rule checks it.
 */
interface BaseValidator {
  const?: unknown; // exactly this value or fails.
  enum?: unknown[]; // exactly one of these values or fails.
  required?: boolean; // when required=true, an input with no value fails, and so does an empty list.
  /**
   * The texts of the app, by the name of the rule. A required input with no value shows `required`,
   * or `invalid` when there is no `required`.
   */
  messages?: Record<string, Localizable>;
}

const stringFormat = {
  email: { schema: email() },
  hostname: { schema: hostname() },
  ipv4: { schema: ipv4() },
  ipv6: { schema: ipv6() },
  url: { schema: url() },
  uuid: { schema: uuid() },
  date: { schema: iso.date() },
  time: { schema: iso.time() },
  'date-time': { schema: iso.datetime({ local: true, offset: true }) },
  duration: { schema: iso.duration() },
};

type StringFormat = keyof typeof stringFormat;
const stringFormatKeys = Object.keys(stringFormat) as StringFormat[];

export interface StringValidator extends BaseValidator {
  type: 'string';
  minLength?: number;
  maxLength?: number;
  exactLength?: number; // a fixed length, such as a one-time code's
  pattern?: string; // the text of a JavaScript regular expression, with no slashes and no flags
  format?: StringFormat;
}

export interface NumberValidator extends BaseValidator {
  type: 'number' | 'integer';
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
}

export interface BooleanValidator extends BaseValidator {
  type: 'boolean';
}

export interface ArrayValidator extends BaseValidator {
  type: 'array';
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  items?: Validator;
}

const fileStatuses = ['uploading', 'uploaded', 'error'] as const;

/**
 * Validates the envelope stored by the `fileUpload` widget (`FileItem | null`).
 * `blockPendingUploads` (default `true`) fails while the item's status is not
 * `uploaded`, so an in-progress or failed upload cannot be submitted.
 */
export interface FileValidator extends BaseValidator {
  type: 'file';
  blockPendingUploads?: boolean;
}

/**
 * Validates the envelope array stored by the `multiFileUpload` widget
 * (`FileItem[]`). `required` means non-empty, like `array`.
 */
export interface FilesValidator extends BaseValidator {
  type: 'files';
  minItems?: number;
  maxItems?: number;
  blockPendingUploads?: boolean;
}

/**
 * Validates a range stored as `{ start, end }`, like the `rangeSlider` widget's. A value must have
 * both ends set, with `start` no later than `end`, or it is `invalid`.
 */
export interface RangeValidator extends BaseValidator {
  type: 'range';
}

export interface CustomValidator {
  type: 'custom';
  required?: boolean;
  [key: string]: unknown;
}
export type CustomValidatorSchemaFn = (input: any) => StandardSchemaV1;
export type CustomValidatorSchemas = {
  [key: string]: CustomValidatorSchemaFn;
};

// --- Union of all supported types ---
export type Validator =
  | StringValidator
  | NumberValidator
  | BooleanValidator
  | ArrayValidator
  | FileValidator
  | FilesValidator
  | RangeValidator
  | CustomValidator;

/** A validator whose rules this package knows. The host knows the rules of the others. */
type BuiltInValidator = Exclude<Validator, CustomValidator>;

// --------------------------------
//
// Schema
//
// --------------------------------

export const initValidators =
  (customValidators?: CustomValidatorSchemas): ValidatorFn<Validator> =>
  (validator: Validator, localization?: I18nTranslator): StandardSchemaV1 => {
    if (validator.type === 'custom') {
      if (!customValidators) {
        throw new Error(
          'Validator type "custom" requires a customValidators object, but it was not supplied.',
        );
      }
      return fromCustomValidator(validator, customValidators);
    }
    return withRuleForNoValue(validator, schemaOfValue(validator, localization), localization);
  };

/**
 * Makes the schema of a type. It gets no `undefined`, `null` or empty text, because
 * {@link withRuleForNoValue} answers for them.
 *
 * A rule that cannot check anything, such as a `pattern` that is no regular expression or an unknown
 * `format`, gives a schema that throws the reason for each value. This function does not throw it,
 * because an optional input with no value must stay valid.
 */
function schemaOfValue(
  validator: BuiltInValidator,
  localization: I18nTranslator | undefined,
): StandardSchemaV1 {
  const makeSchema = schemaMakerOf(validator);
  try {
    return makeSchema(localization);
  } catch (reason) {
    return schemaThatThrows(reason);
  }
}

type SchemaMaker = (localization: I18nTranslator | undefined) => StandardSchemaV1;

/** Gives the function that makes the schema of a type. It throws for an unknown type. */
function schemaMakerOf(validator: BuiltInValidator): SchemaMaker {
  switch (validator.type) {
    case 'string':
      return (localization) => fromStringValidator(validator, localization);

    case 'integer':
    case 'number':
      return (localization) => fromNumberValidator(validator, localization);

    case 'boolean':
      return (localization) => fromBooleanValidator(validator, localization);

    case 'array':
      return (localization) => fromArrayValidator(validator, localization);

    case 'file':
      return (localization) => fromFileValidator(validator, localization);

    case 'files':
      return (localization) => fromFilesValidator(validator, localization);

    case 'range':
      return (localization) => fromRangeValidator(validator, localization);

    default: {
      const unknownValidator: never = validator;
      throw new Error(
        `Unknown validator config: ${JSON.stringify(unknownValidator)}. The "type" property must be one of: "string", "number", "integer", "boolean", "array", "file", "files", "range", "custom".`,
      );
    }
  }
}

/**
 * Adds the rule for an input with no value, which is the same for each type: an optional input is
 * valid, and a required one shows one message.
 */
function withRuleForNoValue(
  v: BuiltInValidator,
  schema: StandardSchemaV1,
  localization: I18nTranslator | undefined,
): StandardSchemaV1 {
  const standard = schema['~standard'];
  const requiredMsg = isRequired(v)
    ? (resolveMessage(v.messages?.['required'], localization) ??
      resolveMessage(v.messages?.['invalid'], localization) ??
      DEFAULT_REQUIRED_MESSAGE)
    : undefined;
  return {
    '~standard': {
      ...standard,
      validate(value) {
        if (!isNoValue(value)) {
          return standard.validate(value);
        }
        return requiredMsg === undefined ? { value } : { issues: [{ message: requiredMsg }] };
      },
    },
  };
}

function isNoValue(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/**
 * A `required` that is one `{{ }}` can give a value that is not a boolean. The widgets show the
 * required mark for such a value too.
 */
function isRequired(v: BuiltInValidator): boolean {
  return Boolean(v.required);
}

/**
 * A rule with the value `null` is no rule, as a rule that the validator does not have. A
 * validator that a `{{ }}` gives has `null` for a limit that the form data does not have.
 */
function hasValue<Value>(value: Value | null | undefined): value is Value {
  return value !== undefined && value !== null;
}

/**
 * Gives the text of a message. An empty text is no text: a translation that nobody wrote yet must
 * not show an empty line.
 */
function resolveMessage(
  message: Localizable | null | undefined,
  localization: I18nTranslator | undefined,
): string | undefined {
  if (!hasValue(message)) {
    return undefined;
  }
  if (typeof message === 'string') {
    return message || undefined;
  }
  return (
    localization?.translate(message.key, message.params, message.default) ||
    message.default ||
    undefined
  );
}

function schemaThatThrows(reason: unknown): StandardSchemaV1 {
  return {
    '~standard': {
      version: 1,
      vendor: 'golemui',
      validate() {
        throw reason;
      },
    },
  };
}

function fromStringValidator(v: StringValidator, localization?: I18nTranslator) {
  const invalidMsg = resolveMessage(v.messages?.['invalid'], localization);
  let schema = invalidMsg ? string(invalidMsg) : string();

  if (typeof v.minLength === 'number') {
    const msg = resolveMessage(v.messages?.['minLength'], localization);
    const threshold = v.minLength;
    schema = schema.check(
      msg
        ? refine((val) => (val as string).length >= threshold, { error: msg })
        : minLength(threshold),
    );
  }

  if (typeof v.maxLength === 'number') {
    const msg = resolveMessage(v.messages?.['maxLength'], localization);
    const threshold = v.maxLength;
    schema = schema.check(
      msg
        ? refine((val) => (val as string).length <= threshold, { error: msg })
        : maxLength(threshold),
    );
  }

  if (typeof v.exactLength === 'number') {
    const msg = resolveMessage(v.messages?.['exactLength'], localization);
    const expected = v.exactLength;
    schema = schema.check(
      msg ? refine((val) => (val as string).length === expected, { error: msg }) : length(expected),
    );
  }

  if (typeof v.pattern === 'string') {
    const msg = resolveMessage(v.messages?.['pattern'], localization);
    const re = new RegExp(v.pattern);
    schema = schema.check(
      msg ? refine((val) => re.test(val as string), { error: msg }) : regex(re),
    );
  }

  if (v.enum) {
    const enum_ = v.enum;
    const msg = resolveMessage(v.messages?.['enum'], localization);
    schema = schema.check(refine((val) => enum_.includes(val), msg ? { error: msg } : undefined));
  }

  if (hasValue(v.const)) {
    const msg = resolveMessage(v.messages?.['const'], localization);
    schema = schema.check(refine((val) => val === v.const, msg ? { error: msg } : undefined));
  }

  if (hasValue(v.format)) {
    if (stringFormatKeys.includes(v.format)) {
      const msg = resolveMessage(v.messages?.['format'], localization);
      schema = schema.check(
        msg
          ? superRefine((val, ctx) => {
              // TODO: fix this `as unknown as StandardSchemaV1.Result<unknown>` typing
              const result = standardValidate(
                stringFormat[v.format!].schema,
                val,
              ) as unknown as StandardSchemaV1.Result<unknown>;
              if (!isStandardValidateSuccess(result)) {
                ctx.addIssue({ code: 'custom', path: [], message: msg });
              }
            })
          : stringFormat[v.format].schema,
      );
    } else {
      throw new Error(
        `Unknown string validation format: ${JSON.stringify(v.format)}. The "format" property must be one of: ${stringFormatKeys.map((key) => `"${key}"`).join(', ')}.`,
      );
    }
  }

  return schema;
}

/**
 * JavaScript uses IEEE 754 floats.
 * Simple modulo (%) is unreliable for non-integers.
 */
const isSafeMultipleOf = (n: number, step: number): boolean => {
  if (step === 0) {
    return false;
  }
  const division = n / step;
  return Math.abs(division - Math.round(division)) < 1e-10;
};

function fromNumberValidator(v: NumberValidator, localization?: I18nTranslator) {
  const invalidMsg = resolveMessage(v.messages?.['invalid'], localization);
  let schema = invalidMsg ? number(invalidMsg) : number();

  if (v.type === 'integer') {
    // With no text of its own, the check gives the text of the library also with `messages.invalid`.
    schema = schema.check(invalidMsg ? int(invalidMsg) : int());
  }

  if (hasValue(v.minimum)) {
    const msg = resolveMessage(v.messages?.['minimum'], localization);
    const t = v.minimum;
    schema = schema.check(msg ? refine((n) => n >= t, { error: msg }) : minimum(t));
  }

  if (hasValue(v.maximum)) {
    const msg = resolveMessage(v.messages?.['maximum'], localization);
    const t = v.maximum;
    schema = schema.check(msg ? refine((n) => n <= t, { error: msg }) : maximum(t));
  }

  if (hasValue(v.exclusiveMinimum)) {
    const msg = resolveMessage(v.messages?.['exclusiveMinimum'], localization);
    const t = v.exclusiveMinimum;
    schema = schema.check(refine((n) => n > t, msg ? { error: msg } : undefined));
  }

  if (hasValue(v.exclusiveMaximum)) {
    const msg = resolveMessage(v.messages?.['exclusiveMaximum'], localization);
    const t = v.exclusiveMaximum;
    schema = schema.check(refine((n) => n < t, msg ? { error: msg } : undefined));
  }

  if (hasValue(v.multipleOf)) {
    const msg = resolveMessage(v.messages?.['multipleOf'], localization);
    const t = v.multipleOf;
    schema = schema.check(refine((n) => isSafeMultipleOf(n, t), msg ? { error: msg } : undefined));
  }

  if (v.enum) {
    const enum_ = v.enum;
    const msg = resolveMessage(v.messages?.['enum'], localization);
    schema = schema.check(refine((val) => enum_.includes(val), msg ? { error: msg } : undefined));
  }

  if (hasValue(v.const)) {
    const msg = resolveMessage(v.messages?.['const'], localization);
    schema = schema.check(refine((val) => val === v.const, msg ? { error: msg } : undefined));
  }

  return schema;
}

function fromBooleanValidator(v: BooleanValidator, localization?: I18nTranslator) {
  const invalidMsg = resolveMessage(v.messages?.['invalid'], localization);
  let schema = invalidMsg ? boolean(invalidMsg) : boolean();

  if (hasValue(v.const)) {
    const msg = resolveMessage(v.messages?.['const'], localization);
    schema = schema.check(refine((val) => val === v.const, msg ? { error: msg } : undefined));
  }

  return schema;
}

function fromArrayValidator(v: ArrayValidator, localization?: I18nTranslator) {
  const invalidMsg = resolveMessage(v.messages?.['invalid'], localization);
  let schema = invalidMsg ? array(any(), invalidMsg) : array(any());

  if (isRequired(v)) {
    const msg = resolveMessage(v.messages?.['required'], localization) ?? DEFAULT_REQUIRED_MESSAGE;
    schema = schema.check(refine((val) => (val as unknown[]).length > 0, { error: msg }));
  }

  if (typeof v.minItems === 'number') {
    const msg = resolveMessage(v.messages?.['minItems'], localization);
    const threshold = v.minItems;
    schema = schema.check(
      msg
        ? refine((val) => (val as unknown[]).length >= threshold, { error: msg })
        : minLength(threshold),
    );
  }

  if (typeof v.maxItems === 'number') {
    const msg = resolveMessage(v.messages?.['maxItems'], localization);
    const threshold = v.maxItems;
    schema = schema.check(
      msg
        ? refine((val) => (val as unknown[]).length <= threshold, { error: msg })
        : maxLength(threshold),
    );
  }

  if (v.uniqueItems === true) {
    const msg =
      resolveMessage(v.messages?.['uniqueItems'], localization) ?? DEFAULT_UNIQUE_ITEMS_MESSAGE;
    schema = schema.check(refine((val) => hasUniqueItems(val as unknown[]), { error: msg }));
  }

  return schema;
}

const DEFAULT_UNIQUE_ITEMS_MESSAGE = 'Items must be unique';

/** Whether two values are equal by content. Arrays and plain objects are compared deeply. */
function areValuesEqual(first: unknown, second: unknown): boolean {
  // `Object.is` makes NaN equal to NaN. `===` makes 0 equal to -0.
  if (Object.is(first, second) || first === second) {
    return true;
  }
  if (first instanceof Date && second instanceof Date) {
    return first.getTime() === second.getTime();
  }
  if (Array.isArray(first) && Array.isArray(second)) {
    return (
      first.length === second.length &&
      first.every((item, index) => areValuesEqual(item, second[index]))
    );
  }
  if (isPlainObject(first) && isPlainObject(second)) {
    const firstKeys = Object.keys(first);
    return (
      firstKeys.length === Object.keys(second).length &&
      firstKeys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(second, key) &&
          areValuesEqual(first[key], second[key]),
      )
    );
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasUniqueItems(items: unknown[]): boolean {
  for (let index = 0; index < items.length; index++) {
    for (let otherIndex = index + 1; otherIndex < items.length; otherIndex++) {
      if (areValuesEqual(items[index], items[otherIndex])) {
        return false;
      }
    }
  }
  return true;
}

const DEFAULT_REQUIRED_MESSAGE = 'This field is required';
const DEFAULT_INVALID_FILE_MESSAGE = 'Invalid file';
const DEFAULT_PENDING_UPLOADS_MESSAGE = 'Wait for the upload to finish';

/**
 * Structural check of one `FileItem` envelope (see `@golemui/gui-shared`). The
 * validators lib sits below gui-shared, so the shape is mirrored here rather
 * than imported.
 */
function isFileItem(val: unknown): val is { status: (typeof fileStatuses)[number] } {
  if (val === null || typeof val !== 'object') {
    return false;
  }
  const item = val as Record<string, unknown>;
  return (
    typeof item['id'] === 'string' &&
    typeof item['name'] === 'string' &&
    typeof item['size'] === 'number' &&
    typeof item['type'] === 'string' &&
    typeof item['status'] === 'string' &&
    (fileStatuses as readonly string[]).includes(item['status'])
  );
}

function fromFileValidator(v: FileValidator, localization?: I18nTranslator) {
  const invalidMsg =
    resolveMessage(v.messages?.['invalid'], localization) ?? DEFAULT_INVALID_FILE_MESSAGE;
  const pendingMsg =
    resolveMessage(v.messages?.['pendingUploads'], localization) ?? DEFAULT_PENDING_UPLOADS_MESSAGE;
  const blockPending = v.blockPendingUploads !== false;

  return any().check(
    superRefine((val, ctx) => {
      if (!isFileItem(val)) {
        ctx.addIssue({ code: 'custom', message: invalidMsg });
        return;
      }
      if (blockPending && val.status !== 'uploaded') {
        ctx.addIssue({ code: 'custom', message: pendingMsg });
      }
    }),
  );
}

function fromFilesValidator(v: FilesValidator, localization?: I18nTranslator) {
  const invalidMsg =
    resolveMessage(v.messages?.['invalid'], localization) ?? DEFAULT_INVALID_FILE_MESSAGE;
  let schema = array(any(), invalidMsg).check(
    refine((val) => (val as unknown[]).every(isFileItem), { error: invalidMsg }),
  );

  if (isRequired(v)) {
    const msg = resolveMessage(v.messages?.['required'], localization) ?? DEFAULT_REQUIRED_MESSAGE;
    schema = schema.check(refine((val) => (val as unknown[]).length > 0, { error: msg }));
  }

  if (typeof v.minItems === 'number') {
    const msg = resolveMessage(v.messages?.['minItems'], localization);
    const threshold = v.minItems;
    schema = schema.check(
      msg
        ? refine((val) => (val as unknown[]).length >= threshold, { error: msg })
        : minLength(threshold),
    );
  }

  if (typeof v.maxItems === 'number') {
    const msg = resolveMessage(v.messages?.['maxItems'], localization);
    const threshold = v.maxItems;
    schema = schema.check(
      msg
        ? refine((val) => (val as unknown[]).length <= threshold, { error: msg })
        : maxLength(threshold),
    );
  }

  if (v.blockPendingUploads !== false) {
    const msg =
      resolveMessage(v.messages?.['pendingUploads'], localization) ??
      DEFAULT_PENDING_UPLOADS_MESSAGE;
    // Foreign items are already reported by the `invalid` refinement above.
    schema = schema.check(
      refine(
        (val) =>
          (val as unknown[]).every((item) => !isFileItem(item) || item.status === 'uploaded'),
        { error: msg },
      ),
    );
  }

  return schema;
}

function fromCustomValidator(
  v: CustomValidator,
  customValidators: CustomValidatorSchemas,
): StandardSchemaV1 {
  const custom = withOptional(v, (v) => {
    let schema = any();

    filterTap(
      Object.keys(v),
      // filter non-custom validator keys
      (key) => key !== 'type' && key !== 'required',
      (key) => {
        // This originates from the validator field in the JSON form
        const validatorInput = v[key];
        // This originates from the user-defined custom validators in the form
        const resolvedSchemaFn = customValidators[key];
        if (!resolvedSchemaFn) {
          const registeredRules = Object.keys(customValidators)
            .map((rule) => `"${rule}"`)
            .join(', ');
          throw new Error(
            `Unknown custom validator rule "${key}". Registered rules: ${registeredRules || '(none)'}.`,
          );
        }
        const resolvedSchema = resolvedSchemaFn(validatorInput);

        schema = schema.check(
          superRefine((val, ctx) => {
            const result = standardValidate(
              resolvedSchema,
              val,
            ) as StandardSchemaV1.Result<unknown>;
            if (!isStandardValidateSuccess(result)) {
              const firstError = result.issues[0];
              ctx.addIssue({
                code: 'custom',
                path: [],
                message: firstError?.message || `Validation failed for ${key}`,
              });
            }
          }),
        );
      },
    );

    return schema;
  });
  // Zod's Standard Schema entry retries a thrown check asynchronously. Core validates in one
  // dispatch and needs the original exception, including the handle to a nested rejection.
  return {
    '~standard': {
      ...custom['~standard'],
      validate(value) {
        const parsed = custom.safeParse(value);
        return parsed.success ? { value: parsed.data } : { issues: parsed.error.issues };
      },
    },
  };
}

const DEFAULT_INVALID_RANGE_MESSAGE = 'Invalid range';

/** Whether a value is a range with both ends set, the start no later than the end. */
function isRange(val: unknown): boolean {
  if (val === null || typeof val !== 'object') return false;
  const { start, end } = val as { start?: unknown; end?: unknown };
  if (start == null || end == null || typeof start !== typeof end) return false;
  return (start as number) <= (end as number);
}

function fromRangeValidator(v: RangeValidator, localization?: I18nTranslator) {
  const invalidMsg =
    resolveMessage(v.messages?.['invalid'], localization) ?? DEFAULT_INVALID_RANGE_MESSAGE;
  return any().check(refine(isRange, { error: invalidMsg }));
}

// Only for the `custom` type: the rules of the host get every value but the `undefined` of an
// optional input.
function withOptional<T extends ZodMiniType, V extends Validator>(
  validator: V,
  builder: (v: V) => T,
): T | ZodMiniOptional<T> {
  const schema = builder(validator);
  if (!validator.required) {
    return optional(schema);
  }
  return schema;
}
