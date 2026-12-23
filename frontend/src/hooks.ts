import { useEffect, useState } from "react";

// Loads data when the screen opens and gives back { data, error, loading, reload }.
// While reloading, the old data stays on screen, so the page does not flash empty.
export function useFetch<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ data: s.data, loading: true }));
    load().then(
      (data) => { if (!cancelled) setState({ data, loading: false }); },
      (error: Error) => { if (!cancelled) setState({ error, loading: false }); },
    );
    return () => { cancelled = true; };
    // load is a new function every render, so only tick and deps decide when to load again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);

  return { ...state, reload: () => setTick((t) => t + 1) };
}

// Sets the browser tab title for the current screen.
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | CaseCompass`;
  }, [title]);
}
