import { useSyncExternalStore } from 'react';

const wide = matchMedia('(min-width: 761px)');
const subscribe = (notify) => {
  wide.addEventListener('change', notify);
  return () => wide.removeEventListener('change', notify);
};

export const useWide = () => useSyncExternalStore(subscribe, () => wide.matches);

/** Always open where there is room, folded away on a phone. */
export function Fold({ summary, children }) {
  return useWide() ? children : <details className="fold"><summary>{summary}</summary>{children}</details>;
}
