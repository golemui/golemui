import { describe, expect, it } from 'vitest';
import { type WidgetError } from '../instances/widget-error';
import { errorOfWidgetError } from './widget-error-as-error';

/**
 * The `Error` that the fallback of a binding gets for an error of a widget.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/widget-error-as-error.spec.ts
 */

const errorWith = (message: string): WidgetError => ({
  code: 40,
  message,
  field: 'props.text',
  hasGoodUpdate: false,
});

describe('errorOfWidgetError', () => {
  it('gives an Error with the message of the widget error and the widget error as its cause', () => {
    const widgetError = errorWith('[40] no name');

    const error = errorOfWidgetError(widgetError);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('[40] no name');
    expect((error as { cause?: unknown }).cause === widgetError).toBe(true);
  });

  it('gives cause the attributes of the cause option of the Error constructor', () => {
    const error = errorOfWidgetError(errorWith('[40] no name'));

    expect(Object.getOwnPropertyDescriptor(error, 'cause')).toMatchObject({
      enumerable: false,
      writable: true,
      configurable: true,
    });
  });

  it('gives the same Error for the same widget error, and another Error for another widget error', () => {
    const widgetError = errorWith('[40] no name');
    const equalWidgetError = errorWith('[40] no name');

    const first = errorOfWidgetError(widgetError);

    expect(errorOfWidgetError(widgetError) === first).toBe(true);
    expect(errorOfWidgetError(equalWidgetError) === first).toBe(false);
  });
});
