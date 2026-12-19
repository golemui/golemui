import { type Action } from '../../store/actions.js';
import { type Middleware, type State } from '../../store/model.js';

interface DevToolsConnection {
  init(state: unknown): void;
  send(action: unknown, state: unknown): void;
}

declare global {
  interface Window {
    __REDUX_DEVTOOLS_EXTENSION__?: {
      connect(options?: { name?: string }): DevToolsConnection;
    };
  }
}

export function devToolsMiddleware(name = 'GolemUI Form Store'): Middleware<State, Action> {
  return (api) => {
    const ext = typeof window !== 'undefined' ? window.__REDUX_DEVTOOLS_EXTENSION__ : undefined;
    const devTools = ext?.connect({ name });
    devTools?.init(api.getState());

    return (next) => (action) => {
      next(action);
      if (devTools) {
        devTools.send(action, api.getState());
      }
    };
  };
}
