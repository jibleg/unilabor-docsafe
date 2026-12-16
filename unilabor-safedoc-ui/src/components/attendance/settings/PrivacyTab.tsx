import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, FilePlus2, Info, Lock, Undo2 } from 'lucide-react';
import { getApiErrorMessage } from '../../../api/service';
import { getPrivacyNotice, withdrawPrivacyNotice, type PrivacyNotice, type PrivacyNoticeAdminView } from '../../../api/service.api-attendance-privacy';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { matchesSearch } from '../../../utils/search';
import { Pagination } from '../../Pagination';
import { inputClass, primaryButtonClass, secondaryButtonClass } from '../devices/ModalShell';
import { formatDate } from '../shared/format';
import { EnforcementDrawer } from './EnforcementDrawer';
import { PrivacyNoticeDrawer } from './PrivacyNoticeDrawer';
import { TabStatus } from './TabStatus';

const PAGE_SIZES = [30, 50, 70];

const dateTime = (value: string): string =>
  new Date(value).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

const enforcementLabel = (notice: PrivacyNotice): string => {
  if (notice.enforced) return 'Bloqueo activo';
  return notice.enforced_from ? `Bloquea desde el ${formatDate(notice.enforced_from)}` : 'Sin bloqueo';
};

/** Aviso de privacidad: versión vigente, quién falta por firmar y versiones anteriores. */
export const PrivacyTab = () => {
  const [view, setView] = useState<PrivacyNoticeAdminView | null>(null);
  const [error, setError] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [editingLock, setEditingLock] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

  const load = useCallback(
    () =>
      getPrivacyNotice()
        .then((data) => {
          setView(data);
          setError(false);
        })
        .catch(() => setError(true)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const found = useMemo(() => (view?.employees ?? []).filter((item) => matchesSearch(search, item.full_name, item.branch_name)), [view, search]);

  if (!view) return <TabStatus loading={!error} error={error} onRetry={() => void load()} label="Cargando aviso…" />;

  const { current, versions, employees } = view;
  const signed = employees.filter((item) => item.signed_at).length;
  const totalPages = Math.max(1, Math.ceil(found.length / pageSize));
  const visible = found.slice((Math.min(page, totalPages) - 1) * pageSize, Math.min(page, totalPages) * pageSize);

  const withdraw = async () => {
    const ok = await confirmAction('Retirar aviso', 'Ya no se pedirá la firma ni se bloquearán las solicitudes de vacaciones. Las firmas recabadas se conservan.', 'Retirar', 'danger');
    if (!ok) return;
    try {
      setView(await withdrawPrivacyNotice());
      notifySuccess('Aviso retirado.');
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo retirar el aviso.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${current ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
            {current ? `Versión ${current.version} vigente · ${signed} de ${employees.length} firmados` : 'Sin aviso vigente'}
          </span>
          {current ? (
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${current.enforced ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
              {enforcementLabel(current)}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {current ? (
            <>
              <button type="button" className={secondaryButtonClass} onClick={() => setEditingLock(true)}>
                <Lock size={16} /> Bloqueo
              </button>
              <button type="button" className={secondaryButtonClass} onClick={() => void withdraw()}>
                <Undo2 size={16} /> Retirar
              </button>
            </>
          ) : null}
          <button type="button" className={primaryButtonClass} onClick={() => setPublishing(true)}>
            <FilePlus2 size={16} /> {current ? 'Nueva versión' : 'Publicar aviso'}
          </button>
        </div>
      </div>

      <p className="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
        <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
        Cada colaborador firma el aviso en Mis vacaciones. Desde la fecha de bloqueo no podrá solicitar sin firmarlo; las solicitudes que captura RH no lo exigen.
      </p>

      {current ? (
        <section className="rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/90 p-4">
          <h2 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">{current.title}</h2>
          <div role="region" aria-label="Texto vigente" tabIndex={0} className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-sm text-[var(--unilabor-ink)]">
            {current.body}
          </div>
        </section>
      ) : null}

      {current ? (
        <section className="space-y-3">
          <input
            type="search"
            aria-label="Buscar colaborador"
            placeholder="Buscar colaborador o sucursal"
            className={`${inputClass} sm:max-w-sm`}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/90">
            {visible.map((item) => (
              <li key={item.employee_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={item.full_name}>{item.full_name}</p>
                  <p className="truncate text-xs text-slate-500">{item.branch_name ?? 'Sin sucursal'}</p>
                </div>
                {item.signed_at ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={14} aria-hidden /> {dateTime(item.signed_at)}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-amber-700">
                    <Clock size={14} aria-hidden /> {item.has_user ? 'Pendiente' : 'Sin usuario'}
                  </span>
                )}
              </li>
            ))}
            {found.length === 0 ? <li className="p-6 text-center text-sm text-slate-500">Sin coincidencias.</li> : null}
          </ul>
          {found.length > PAGE_SIZES[0] ? (
            <Pagination
              page={Math.min(page, totalPages)}
              totalPages={totalPages}
              total={found.length}
              pageSize={pageSize}
              onPageChange={setPage}
              pageSizeOptions={PAGE_SIZES}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          ) : null}
        </section>
      ) : null}

      {versions.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">Versiones</h2>
          <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/90">
            {versions.map((item) => (
              <li key={item.id} className="px-4 py-2.5 text-sm">
                <p className="font-semibold text-[var(--unilabor-ink)]">Versión {item.version} · {item.withdrawn_at ? 'Retirada' : 'Vigente'}</p>
                <p className="text-xs text-slate-500">
                  {dateTime(item.published_at)}{item.published_by_name ? ` · ${item.published_by_name}` : ''} · {item.signed_count} {item.signed_count === 1 ? 'firma' : 'firmas'}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {current ? (
        <EnforcementDrawer
          open={editingLock}
          current={current}
          onClose={() => setEditingLock(false)}
          onSaved={(next) => {
            setView(next);
            setEditingLock(false);
          }}
        />
      ) : null}
      <PrivacyNoticeDrawer
        open={publishing}
        current={current}
        onClose={() => setPublishing(false)}
        onPublished={(next) => {
          setView(next);
          setPublishing(false);
        }}
      />
    </div>
  );
};
