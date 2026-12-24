import { BehaviorSubject, distinctUntilChanged, type Observable } from 'rxjs';
import { type FormStoreOptions } from './form-store-options.js';
import { type ValidatorFn } from './form-validator.js';
import { type I18nTranslator } from './i18n.js';
import { type ExpressionFunctions, type ValidateOn } from './shared.js';
import { type Action } from './store/actions.js';
import {
  createInitialState,
  type Middleware,
  type MiddlewareAPI,
  type State,
} from './store/model.js';
import { reducer } from './store/reducer.js';
import { type ExpressionPolicy } from './utils/check-expression.js';

export function createFormStore(
  middlewares: Middleware<State, Action>[] = [],
  validators: ValidatorFn<any>,
  validateOn: ValidateOn,
  localization: I18nTranslator,
  functions: ExpressionFunctions = {},
  expressionPolicy: ExpressionPolicy = 'warn',
  metaScopeRoots?: readonly string[],
  options?: FormStoreOptions,
): FormStore {
  const subject = new BehaviorSubject<State>(createInitialState(localization.lang));
  const state$ = subject.asObservable().pipe(distinctUntilChanged());
  const reducerFn = reducer({
    validators,
    validateOn,
    localization,
    functions,
    expressionPolicy,
    metaScopeRoots,
    options,
  });

  function baseDispatch(action: Action) {
    const current = subject.getValue();
    const next = reducerFn(current, action);
    subject.next(next);
  }

  let realDispatch: (action: Action) => void = baseDispatch;

  const middlewareAPI: MiddlewareAPI<State, Action> = {
    getState: () => subject.getValue(),
    dispatch: (action) => realDispatch(action), // reference is updated later
  };

  // Compose middleware chain
  const chain = middlewares.map((mw) => mw(middlewareAPI));
  realDispatch = chain.reduceRight((next, mw) => mw(next), baseDispatch);

  return {
    state$,
    dispatch: realDispatch,
    getState: () => subject.getValue(),
  };
}

export type FormStore = {
  state$: Observable<State>;
  dispatch: (action: Action) => void;
  getState: () => State;
};
