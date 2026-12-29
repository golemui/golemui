import { Component, input, type Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type FormInitConfig,
  type FormSubmitEvent,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form
    [config]="config"
    [validators]="validators"
    [formOnlyWithSubmit]="formOnlyWithSubmit()"
    (formSubmit)="formSubmit($event)"
  />`,
})
class FormHostComponent {
  formOnlyWithSubmit = input.required<boolean>();
  config: FormInitConfig<Type<WithWidget>> = {
    ...buildConfig(),
    formDef: {
      form: {
        uid: 'root',
        kind: 'layout',
        type: 'flex',
        children: [
          { kind: 'action', type: 'button', uid: 'save', label: 'Save', actionType: 'submit' },
        ],
      },
    },
  };
  validators = noopValidators;
  formSubmit = vi.fn<(event: FormSubmitEvent) => void>();
}

let fixture: ComponentFixture<FormHostComponent>;

/** Mounts a form with a submit button inside a parent that listens to `submit`. */
function mountForm(formOnlyWithSubmit: boolean) {
  fixture = TestBed.createComponent(FormHostComponent);
  const parent = fixture.nativeElement as HTMLElement;
  const parentSubmit = vi.fn((event: Event) => event.defaultPrevented);
  parent.addEventListener('submit', parentSubmit);
  fixture.componentRef.setInput('formOnlyWithSubmit', formOnlyWithSubmit);
  fixture.detectChanges();
  const form = parent.querySelector('form') as HTMLFormElement;
  return { form, parentSubmit, formSubmit: fixture.componentInstance.formSubmit };
}

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

afterEach(() => {
  fixture.destroy();
});

describe('the native submit event of a form', () => {
  it('reaches an element around the form, with its default action prevented', () => {
    const { form, parentSubmit, formSubmit } = mountForm(false);

    form.requestSubmit();

    expect(parentSubmit).toHaveBeenCalledTimes(1);
    expect(parentSubmit).toHaveReturnedWith(true);
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });

  it('stops at the form of a running app, which still sends its own submit', () => {
    const { form, parentSubmit, formSubmit } = mountForm(true);

    form.requestSubmit();

    expect(parentSubmit).not.toHaveBeenCalled();
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });
});
