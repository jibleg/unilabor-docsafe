import { useEffect, useState } from 'react';
import { previewMine } from '../../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../../api/service.parsers';
import type { DraftEvaluation } from '../../../../../types/vacations';
import type { MyKind } from './wizardLogic';

interface PreviewResult {
  key: string;
  evaluation: DraftEvaluation | null;
  error: string;
}

/**
 * Revisión en línea de la selección (motor de reglas del backend), con espera
 * de 350 ms entre toques. Cada respuesta se guarda con la selección que la pidió:
 * mientras no llegue la de la selección actual, está «revisando».
 */
export const useDraftPreview = (kind: MyKind, addList: string[], removeList: string[]) => {
  const [result, setResult] = useState<PreviewResult | null>(null);
  const empty = addList.length === 0 && removeList.length === 0;
  const key = JSON.stringify([kind, addList, removeList]);

  useEffect(() => {
    if (empty) return undefined;
    let active = true;
    const handle = window.setTimeout(() => {
      previewMine({ kind, add_days: addList, remove_days: removeList })
        .then((evaluation) => active && setResult({ key, evaluation, error: '' }))
        .catch((err) => active && setResult({ key, evaluation: null, error: getApiErrorMessage(err, 'No se pudieron revisar las fechas.') }));
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [empty, key, kind, addList, removeList]);

  const fresh = !empty && result?.key === key ? result : null;
  return { evaluation: fresh?.evaluation ?? null, loading: !empty && !fresh, error: fresh?.error ?? '' };
};
