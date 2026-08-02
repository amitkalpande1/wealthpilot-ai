'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Scope = 'me' | 'family';

interface ScopeContextValue {
  scope: Scope;
  setScope: (s: Scope) => void;
}

const ScopeContext = createContext<ScopeContextValue>({ scope: 'me', setScope: () => {} });

export function ScopeProvider({ children }: { children: ReactNode }) {
  const [scope, setScopeState] = useState<Scope>('me');

  useEffect(() => {
    const saved = window.localStorage.getItem('wealthpilot.scope');
    if (saved === 'family' || saved === 'me') setScopeState(saved);
  }, []);

  const setScope = (s: Scope) => {
    setScopeState(s);
    window.localStorage.setItem('wealthpilot.scope', s);
  };

  return <ScopeContext.Provider value={{ scope, setScope }}>{children}</ScopeContext.Provider>;
}

export function useScope() {
  return useContext(ScopeContext);
}
