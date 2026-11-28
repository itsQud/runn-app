import { useCallback, useEffect, useState } from 'react';
import { api, errorText } from './api';

/** Loads JSON from the backend; `reload()` refetches. Pass null to skip. */
export function useApi<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const key = path ? `${path}#${version}` : null;
  const [result, setResult] = useState<{ key: string | null; data?: T; error?: string }>({ key: null });

  useEffect(() => {
    if (!path || !key) return;
    let cancelled = false;
    api<T>(path)
      .then((data) => !cancelled && setResult({ key, data }))
      .catch((err: unknown) => !cancelled && setResult((prev) => ({ key, data: prev.data, error: errorText(err) })));
    return () => {
      cancelled = true;
    };
  }, [path, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const setData = useCallback((data: T) => setResult((prev) => ({ ...prev, data })), []);

  return { data: result.data, error: result.error, loading: Boolean(key) && result.key !== key, reload, setData };
}
