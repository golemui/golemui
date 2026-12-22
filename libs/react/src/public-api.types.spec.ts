import { describe, expectTypeOf, it } from 'vitest';
import type {
  useInputWidget,
  UseInputWidgetReturn,
  useLayoutWidget,
  UseLayoutWidgetReturn,
} from './index';

type RatingProps = { maxRating: number };
type LengthValidator = { required?: boolean; maxLength?: number };
type PanelProps = { title: string };

// A library that wraps a hook writes the name of this type into its declaration files.
describe('the return types of the hooks in the main entry', () => {
  it('exports the return type of useInputWidget', () => {
    expectTypeOf<ReturnType<typeof useInputWidget<number, RatingProps>>>().toEqualTypeOf<
      UseInputWidgetReturn<number, RatingProps>
    >();
    expectTypeOf<
      ReturnType<typeof useInputWidget<string, RatingProps, LengthValidator>>
    >().toEqualTypeOf<UseInputWidgetReturn<string, RatingProps, LengthValidator>>();
  });

  it('exports the return type of useLayoutWidget', () => {
    expectTypeOf<ReturnType<typeof useLayoutWidget<PanelProps>>>().toEqualTypeOf<
      UseLayoutWidgetReturn<PanelProps>
    >();
  });
});
