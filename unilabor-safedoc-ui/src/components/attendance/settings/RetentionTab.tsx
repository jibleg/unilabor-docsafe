import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Info, Pencil, Trash2, Watch } from 'lucide-react';
import { getRetention, type RetentionRow, type RetentionState } from '../../../api/service.api-attendance-retention';
import { listAttendanceSettings, type AttendanceSetting } from '../../../api/service.api-attendance-settings';
import { matchesSearch } from '../../../utils/search';
import { Pagination } from '../../Pagination';
import { inputClass, secondaryButtonClass } from '../devices/ModalShell';
import { formatDate, formatDateTime } from '../shared/format';
import { DeleteBiometricsDrawer } from './DeleteBiometricsDrawer';
import { SettingEditModal } from './SettingEditModal';
import { RETENTION_GROUP } from './settingsHelpers';
import { TabStatus } from './TabStatus';

const PAGE_SIZES = [30, 50, 70];

const STATE: Record<Exclude<RetentionState, 'due'>, { icon: typeof Clock; className: string; label: (row: RetentionRow) => string }> = {
  waiting: { icon: Clock, className: 'text-slate-600', label: (row) => `Desde el ${formatDate(row.due_on)}` },
  on_device: { icon: Watch, className: 'text-amber-700', label: () => 'Por retirar del reloj' },
  deleted: { icon: CheckCircle2, className: 'text-emerald-700', label: (row) => `Eliminados${row.deleted_at ? ` · ${formatDateTime(row.deleted_at)}` : ''}` },
};

/** Conservación: plazo tras la baja y eliminación de biométricos confirmada por RH. */
export const RetentionTab = () => {
  const [rows, setRows] = useState<RetentionRow[] | null>(null);
  const [setting, setSetting] = useState<AttendanceSetting | null>(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState<RetentionRow | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

  const load = useCallback(
    () =>
      Promise.all([getRetention(), listAttendanceSettings()])
        .then(([view, settings]) => {
          setRows(view.rows);
          setSetting(settings.find((item) => item.group === RETENTION_GROUP) ?? null);
          setError(false);
        })
        .catch(() => setError(true)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (!rows) return <TabStatus loading={!error} error={error} onRetry={() => void load()} label="Cargando conservación…" />;

  const found = rows.filter((row) => matchesSearch(search, row.full_name, row.branch_name));
  const totalPages = Math.max(1, Math.ceil(found.length / pageSize));
  const current = Math.min(page, totalPages);
  const visible = found.slice((current - 1) * pageSize, current * pageSize);

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
        <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
        Checadas, resultados, documentos y bitácora se conservan siempre. Tras la baja solo se eliminan rostro y huella, cuando RH lo confirma.
      </p>

      {setting ? (
        <div className="flex items-center gap-3 rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/90 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--unilabor-ink)]">Plazo tras la baja</p>
            <p className="text-xs text-slate-500">Días para poder eliminar los biométricos.</p>
          </div>
          <span className="text-sm font-bold text-[var(--color-brand-700)]">{setting.value} {setting.unit}</span>
          <button type="button" aria-label="Editar plazo" title="Editar plazo" onClick={() => setEditing(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[rgba(15,23,42,0.14)] text-[var(--color-brand-700)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]">
            <Pencil size={15} />
          </button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-[rgba(15,23,42,0.2)] p-10 text-center text-sm text-slate-500">No hay bajas con biométricos registrados.</p>
      ) : (
        <section className="space-y-3">
          <input type="search" aria-label="Buscar colaborador" placeholder="Buscar colaborador o sucursal" className={`${inputClass} sm:max-w-sm`} value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }} />
          <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/90">
            {visible.map((row) => {
              const state = row.state === 'due' ? null : STATE[row.state];
              return (
                <li key={row.employee_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={row.full_name}>{row.full_name}</p>
                    <p className="truncate text-xs text-slate-500">Baja: {formatDate(row.terminated_on)} · {row.branch_name ?? 'Sin sucursal'}</p>
                  </div>
                  {state ? (
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold ${state.className}`} title={row.deleted_by_name ?? undefined}>
                      <state.icon size={14} aria-hidden /> {state.label(row)}
                    </span>
                  ) : (
                    <button type="button" className={`${secondaryButtonClass} shrink-0`} aria-label={`Eliminar biométricos de ${row.full_name}`}
                      onClick={() => {
                        setTarget(row);
                        setOpen(true);
                      }}>
                      <Trash2 size={15} /> Eliminar
                    </button>
                  )}
                </li>
              );
            })}
            {found.length === 0 ? <li className="p-6 text-center text-sm text-slate-500">Sin coincidencias.</li> : null}
          </ul>
          {found.length > PAGE_SIZES[0] ? (
            <Pagination page={current} totalPages={totalPages} total={found.length} pageSize={pageSize} onPageChange={setPage} pageSizeOptions={PAGE_SIZES}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }} />
          ) : null}
        </section>
      )}

      {editing && setting ? (
        <SettingEditModal
          setting={setting}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
        />
      ) : null}
      <DeleteBiometricsDrawer
        open={open}
        row={target}
        onClose={() => setOpen(false)}
        onDeleted={() => {
          setOpen(false);
          void load();
        }}
      />
    </div>
  );
};
