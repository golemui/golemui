import { describe, expect, it } from 'vitest';
import { getWidgetSpec, listWidgetTypes } from './get-widget-spec';
import { validateFormDefinition } from './validate-form-definition';

describe('json_get_widget_spec', () => {
  it('returns schema + example for textinput', () => {
    const r = getWidgetSpec({ widgetType: 'textinput' });
    expect(r.widgetType).toBe('textinput');
    expect(r.kind).toBe('input');
    expect(r.schema.$id).toContain('textinput.schema.json');
    expect(r.example).toMatchObject({ kind: 'input', type: 'textinput' });
  });

  it('throws on unknown widget with the list of known types in the message', () => {
    expect(() => getWidgetSpec({ widgetType: 'nope' })).toThrow(/textinput/);
  });

  it.each([
    'multiRangeCalendar',
    'multiRangeDateInput',
    'multiRangeDatePicker',
    'multiRangeDateTimeCalendar',
    'multiRangeDateTimeInput',
    'multiRangeDateTimePicker',
    'multiRangeTimeInput',
    'multiRangeTimePicker',
  ])('notes of %s say the value is a list of ranges', (widgetType) => {
    expect(getWidgetSpec({ widgetType }).notes.join('\n')).toContain(
      'The value is a LIST of ranges',
    );
  });

  it.each([
    ['rangeCalendar', 'multiRangeCalendar'],
    ['rangeDateInput', 'multiRangeDateInput'],
    ['rangeDatePicker', 'multiRangeDatePicker'],
    ['rangeTimeInput', 'multiRangeTimeInput'],
    ['rangeTimePicker', 'multiRangeTimePicker'],
    ['rangeDateTimeCalendar', 'multiRangeDateTimeCalendar'],
    ['rangeDateTimeInput', 'multiRangeDateTimeInput'],
    ['rangeDateTimePicker', 'multiRangeDateTimePicker'],
  ])('notes of %s say the value is one range and point at %s', (single, multi) => {
    const singleNotes = getWidgetSpec({ widgetType: single }).notes.join('\n');
    expect(singleNotes).toContain('The value is ONE range');
    expect(singleNotes).toContain(`\`${multi}\``);
    expect(getWidgetSpec({ widgetType: multi }).notes.join('\n')).toContain(`\`${single}\``);
  });

  it.each(['dropdown', 'multiDropdown'])(
    'notes of %s teach loading and filtering items at runtime',
    (widgetType) => {
      const notes = getWidgetSpec({ widgetType }).notes.join('\n');
      expect(notes).toContain('on: { load:');
      expect(notes).toContain('on: { filter:');
      expect(notes).toContain('OVERRIDE_WIDGET_PROP');
    },
  );

  it.each(['dropdown', 'multiDropdown'])(
    'notes of %s do not say that the event does not name its widget',
    (widgetType) => {
      const notes = getWidgetSpec({ widgetType }).notes.join('\n');
      expect(notes).not.toContain('does not say which widget sent it');
    },
  );

  it('notes of a widget with a prop that is no free text explain the reference `oneTemplate` of its schema', () => {
    const notes = getWidgetSpec({ widgetType: 'slider' }).notes.join('\n');

    expect(notes).toContain('`oneTemplate`');
    expect(notes).toContain('exactly one `{{ }}`');
  });

  describe('the note about the reference `oneTemplate`', () => {
    const widgets = listWidgetTypes().map((widgetType) => {
      const spec = getWidgetSpec({ widgetType });
      return {
        widgetType,
        schemaHasTheReference: JSON.stringify(spec.schema).includes('#/$defs/oneTemplate'),
        notesHaveTheNote: spec.notes.join('\n').includes('`oneTemplate`'),
      };
    });

    it('is in the notes of every widget whose schema has the reference', () => {
      const widgetsWithTheReference = widgets.filter((widget) => widget.schemaHasTheReference);
      const widgetsWithoutTheNote = widgetsWithTheReference.filter(
        (widget) => !widget.notesHaveTheNote,
      );

      expect(widgetsWithTheReference.map((widget) => widget.widgetType)).toContain('slider');
      expect(widgetsWithoutTheNote.map((widget) => widget.widgetType)).toEqual([]);
    });

    it('is not in the notes of a widget whose schema has no such reference', () => {
      const widgetsWithoutTheReference = widgets.filter((widget) => !widget.schemaHasTheReference);
      const widgetsWithTheNote = widgetsWithoutTheReference.filter(
        (widget) => widget.notesHaveTheNote,
      );

      expect(widgetsWithoutTheReference.map((widget) => widget.widgetType)).toContain('textinput');
      expect(widgetsWithTheNote.map((widget) => widget.widgetType)).toEqual([]);
    });
  });

  it.each(listWidgetTypes())('example for %s validates against the form schema', (widgetType) => {
    const r = getWidgetSpec({ widgetType });
    const result = validateFormDefinition({ formDefinition: { form: [r.example] } });
    if (!result.valid) {
      // eslint-disable-next-line no-console
      console.error(widgetType, JSON.stringify(result.errors, null, 2));
    }
    expect(result.valid).toBe(true);
  });
});
