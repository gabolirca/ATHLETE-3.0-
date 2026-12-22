import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Muestra al instante lo último que se vio (guardado en esta pestaña del navegador) y lo actualiza en cuanto
 * llega lo nuevo. Se usa sessionStorage: dura mientras la pestaña está abierta (sirve al ir y volver del Panel
 * LIRCA) y no deja datos de personas guardados en la computadora al cerrar.
 */
const PREFIX = 'athlete.panel.cache.';

function read<T>(key: string): T | undefined {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // sin espacio o sin almacenamiento: solo se pierde el atajo
  }
}

export function clearCache(): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // sin almacenamiento
  }
}

export function useCached<T>(key: string, fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>(() => read<T>(key));
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(true);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      const fresh = await fetchRef.current();
      write(key, fresh);
      setData(fresh);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setRefreshing(false);
    }
  }, [key]);

  useEffect(() => {
    setData(read<T>(key));
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);

  return { data, error, refreshing, reload, setData };
}
