// #region example
'use client';
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-react';
import { use, type ReactNode } from 'react';

const preloadPromise = preloadFormWidgets({ widgetLoaders }); // one per environment

export function GolemuiProvider({ children }: { children: ReactNode }) {
  use(preloadPromise); // server: waits before emitting HTML; client: waits before hydrating
  return <>{children}</>;
}
// #endregion
