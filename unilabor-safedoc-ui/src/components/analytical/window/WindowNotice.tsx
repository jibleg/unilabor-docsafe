import { CalendarClock, LockOpen } from 'lucide-react';
import { useState } from 'react';
import type { SheetItem } from '../../../api/service.api-analytical';
import type { WindowStatus } from '../../../api/service.api-analytical-windows';
import { useHasPermission } from '../../../utils/permissions';
import { aGhostButton, monthLabel } from '../ui/analyticalStyles';
import { ExtensionModal } from './ExtensionModal';
import { instantLabel } from './windowFormat';

interface Props {
  item: SheetItem;
  status: WindowStatus;
  /** AAAA-MM */
  month: string;
  onOpened: () => void;
}

/** En la captura: hasta cuándo está abierta o, si no lo está, cuándo abre o cerró y cómo abrirla. */
export const WindowNotice = ({ item, status, month, onOpened }: Props) => {
  const canUnlock = useHasPermission('ANALYTICAL.CAPTURE.UNLOCK');
  const [opening, setOpening] = useState(false);

  if (status.state === 'OPEN') {
    return (
      <p className="flex items-center gap-1.5 text-sm text-slate-600">
        <CalendarClock size={15} className="shrink-0" />
        {status.extension
          ? `Apertura extraordinaria hasta el ${instantLabel(status.extension.closes_at)}`
          : `Captura abierta hasta el ${instantLabel(status.closes_at)}`}
        {!status.extension && status.closes_at !== status.period_closes_at && ` · el periodo termina el ${instantLabel(status.period_closes_at)}`}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-3.5 py-2.5">
      <p className="text-sm text-amber-900">
        La captura de {monthLabel(month)}{' '}
        {status.state === 'UPCOMING' ? `abre el ${instantLabel(status.opens_at)}` : `cerró el ${instantLabel(status.closes_at)}`}.
        {!canUnlock && ' Para capturar fuera del periodo pida una apertura extraordinaria al administrador del módulo.'}
      </p>
      {canUnlock && (
        <button type="button" className={aGhostButton} onClick={() => setOpening(true)}>
          <LockOpen size={15} /> Apertura extraordinaria
        </button>
      )}
      {opening && (
        <ExtensionModal
          items={[item]}
          month={month}
          onClose={() => setOpening(false)}
          onOpened={() => {
            setOpening(false);
            onOpened();
          }}
        />
      )}
    </div>
  );
};
