import { useEffect, useState } from 'react';
import { Cpu, ExternalLink, WifiOff } from 'lucide-react';
import { getDevicesOverview, type AttendanceTerminal } from '../../../api/service.api-attendance-devices';
import { HoverTip } from '../../HoverTip';
import type { LiveBoard } from '../../../api/service.api-attendance-boards';
import { formatDateTime } from '../shared/format';
import { BAD_COLOR, GOOD_COLOR } from './boardHelpers';
import { EmptyNote, SectionCard, StatusDot } from './BoardParts';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Relojes activos con IP conocida, por sucursal. Si la consulta falla, el panel se queda sin enlaces. */
const useTerminalsByBranch = (): Map<number, AttendanceTerminal[]> => {
  const [byBranch, setByBranch] = useState<Map<number, AttendanceTerminal[]>>(new Map());
  useEffect(() => {
    let active = true;
    getDevicesOverview()
      .then(({ branches }) => {
        if (active) setByBranch(new Map(branches.map((b) => [b.branch_id, b.terminals.filter((t) => t.is_active && IPV4.test(t.local_ip ?? ''))])));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  return byBranch;
};

/** Portal web del reloj en otra pestaña; su IP es local, solo responde desde la red de la sucursal. */
const PortalLink = ({ terminal, label }: { terminal: AttendanceTerminal; label: string }) => (
  <HoverTip content={`Abrir el portal de ${terminal.name} (${terminal.local_ip}). Solo funciona desde la red de la sucursal.`}>
    <a href={`http://${terminal.local_ip}`} target="_blank" rel="noopener noreferrer"
      aria-label={`${label}: abrir el portal de ${terminal.name} en otra pestaña`} className="inline-flex items-center gap-1">
      {label} <ExternalLink size={12} aria-hidden="true" />
    </a>
  </HoverTip>
);

export const DevicesPanel = ({ board }: { board: LiveBoard }) => {
  const terminalsByBranch = useTerminalsByBranch();
  return (
    <SectionCard title="Agentes y relojes" icon={<Cpu size={18} />}>
      {board.devices.length === 0 ? (
        <EmptyNote>Aún no hay sucursales con agente o relojes configurados.</EmptyNote>
      ) : (
        <ul className="space-y-2">
          {board.devices.map((device) => {
            const online = device.agent?.online ?? false;
            const terminals = terminalsByBranch.get(device.branch_id) ?? [];
            const noAgent = device.agent === null;
            const color = online ? GOOD_COLOR : BAD_COLOR;
            return (
              <li key={device.branch_id} className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[rgba(248,250,252,0.96)] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-[var(--color-brand-700)]">{device.branch_name}</p>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold" style={{ color }}>
                    {online ? <StatusDot color={color} /> : <WifiOff size={13} />}
                    {noAgent ? 'Sin agente' : !online ? 'Fuera de línea' : terminals.length === 1 ? <PortalLink terminal={terminals[0]!} label="En línea" /> : 'En línea'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--unilabor-neutral)]">
                  {device.agent ? `${device.agent.name} · ` : ''}
                  Relojes {device.terminals_online}/{device.terminals_total} en línea · Último evento: {formatDateTime(device.last_event_at)}
                </p>
                {online && terminals.length > 1 && (
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-[var(--color-brand-700)]">
                    {terminals.map((t) => <PortalLink key={t.id} terminal={t} label={t.name} />)}
                  </p>
                )}
                {!online && !noAgent && (
                  <p className="mt-1 text-xs font-medium" style={{ color: BAD_COLOR }}>
                    Sin latido reciente ({formatDateTime(device.agent?.last_heartbeat_at)}). Las checadas pueden llegar con retraso.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
};
