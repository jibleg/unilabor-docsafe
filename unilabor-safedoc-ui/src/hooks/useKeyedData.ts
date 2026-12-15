import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiErrorMessage } from '../api/service.parsers';
import { notifyError } from '../utils/notify';

/**
 * Datos que dependen de una selección (unidad, año…). Al cambiarla se conserva lo
 * anterior hasta que llega lo nuevo, para que la página no se vacíe ni brinque; lo
 * ya visto aparece de inmediato y se actualiza por detrás.
 *
 * `fetch` debe cambiar junto con `key` (useCallback). Con `key` vacía no se carga nada.
 * Mientras `ready` es falso, `data` es de la selección anterior: no debe poder editarse.
 */
export const useKeyedData = <T>(key: string, fetch: () => Promise<T>, failMessage: string) => {
  const [cache, setCache] = useState<Record<string, T>>({});
  const [shownKey, setShownKey] = useState('');
  const [failedKey, setFailedKey] = useState('');
  const requests = useRef<Record<string, number>>({});

  const reload = useCallback(() => {
    if (!key) return;
    const request = (requests.current[key] ?? 0) + 1;
    requests.current[key] = request;
    // Una respuesta atrasada no pisa a una más reciente de la misma selección.
    const isLast = () => requests.current[key] === request;
    fetch()
      .then((value) => {
        if (!isLast()) return;
        setCache((current) => ({ ...current, [key]: value }));
        setFailedKey((current) => (current === key ? '' : current));
      })
      .catch((error) => {
        if (!isLast()) return;
        setFailedKey(key);
        notifyError(getApiErrorMessage(error, failMessage));
      });
  }, [key, fetch, failMessage]);

  useEffect(reload, [reload]);

  const ready = key in cache;
  if (ready && shownKey !== key) setShownKey(key);
  const failed = !ready && key !== '' && failedKey === key;
  const data: T | null = failed ? null : (cache[ready ? key : shownKey] ?? null);

  /** Cambia lo mostrado sin volver a pedirlo (p. ej. tras guardar). */
  const update = useCallback((change: (value: T) => T) => {
    setCache((current) => (key in current ? { ...current, [key]: change(current[key]!) } : current));
  }, [key]);

  return { data, ready, failed, reload, update };
};

/** Para el contenedor de los datos: atenuado y sin interacción mientras son de la selección anterior. */
export const staleProps = (ready: boolean) => ({
  inert: !ready,
  'aria-busy': !ready,
  // Con retraso: si la respuesta llega pronto, no alcanza a parpadear.
  className: ready ? '' : 'opacity-60 transition-opacity delay-150 duration-200',
});
