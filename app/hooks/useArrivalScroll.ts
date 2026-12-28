import { createContext, useContext } from 'react';

export const ArrivalScrollContext = createContext(0);

/** Changes each time AppShell scrolls the window for an arriving page. Anything placed against the window must be measured again then. */
export function useArrivalScroll(): number {
  return useContext(ArrivalScrollContext);
}
