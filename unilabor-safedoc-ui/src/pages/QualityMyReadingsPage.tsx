import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlarmClock, AlertTriangle, BookOpen, CalendarClock, CheckCircle2, PenLine, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { getApiErrorMessage } from '../api/service.parsers';
import {
  getMySignedReadingUrl,
  listMyReadings,
  reportReadingProgress,
  signMyReading,
} from '../api/service.api-quality-reading';
import { MyReadingCard } from '../components/quality/my-readings/MyReadingCard';
import { MyReadingRow } from '../components/quality/my-readings/MyReadingRow';
import { MyReadingsSignedTable } from '../components/quality/my-readings/MyReadingsSignedTable';
import { MyReadingSignModal } from '../components/quality/my-readings/MyReadingSignModal';
import { MyReadingViewerModal } from '../components/quality/my-readings/MyReadingViewerModal';
import { MyReadingsHero } from '../components/quality/my-readings/MyReadingsHero';
import {
  AGENDA_BUCKETS,
  ATTENTION_CARDS,
  agendaBucketOf,
  compareReadings,
  groupOf,
  needsAttention,
  summarize,
  type MyReadingGroup,
} from '../components/quality/my-readings/myReadings.helpers';
import { ReadingStatusChips, type ChipTone, type StatusChipOption } from '../components/quality/reading-room/ReadingStatusChips';
import { useAuthStore } from '../store/useAuthStore';
import type { MyReading } from '../types/models';
import { matchesSearch } from '../utils/search';

type Filter = MyReadingGroup | 'all';

const FILTERS: Array<{ value: Filter; label: string; tone: ChipTone; test: (reading: MyReading) => boolean }> = [
  { value: 'all', label: 'Todas', tone: 'brand', test: (reading) => groupOf(reading) !== null },
  { value: 'todo', label: 'Por leer', tone: 'amber', test: (reading) => groupOf(reading) === 'todo' },
  { value: 'sign', label: 'Por firmar', tone: 'sky', test: (reading) => groupOf(reading) === 'sign' },
  { value: 'expired', label: 'Vencidas', tone: 'rose', test: (reading) => groupOf(reading) === 'expired' },
  { value: 'signed', label: 'Firmadas', tone: 'emerald', test: (reading) => groupOf(reading) === 'signed' },
];

const SectionTitle = ({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) => (
  <div className="flex items-center gap-2">
    {icon}
    <h3 className="text-sm font-bold uppercase tracking-[0.14em] text-[var(--color-brand-700)]">{title}</h3>
    {hint ? <span className="text-xs text-[var(--unilabor-neutral)]">· {hint}</span> : null}
  </div>
);

interface StatTileProps {
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
  tone: string;
  active: boolean;
  onClick: () => void;
}

const StatTile = ({ label, value, hint, icon, tone, active, onClick }: StatTileProps) => (
  <button
    type="button"
    onClick={onClick}
    title={hint}
    aria-pressed={active}
    className={`flex items-center gap-3 rounded-2xl border bg-white px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(11,34,53,0.04)] transition hover:-translate-y-0.5 hover:shadow-md ${
      active ? 'border-[#0ea5a4] ring-2 ring-[rgba(14,165,164,0.2)]' : 'border-[rgba(0,65,106,0.08)]'
    }`}
  >
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>{icon}</span>
    <span className="min-w-0">
      <span className="block text-2xl font-bold leading-none tabular-nums text-[var(--unilabor-ink)]">{value}</span>
      <span className="mt-1 block truncate text-xs font-medium text-[var(--unilabor-neutral)]">{label}</span>
    </span>
  </button>
);

/**
 * «Mis lecturas»: tablero del colaborador con sus documentos del SGC por leer y
 * firmar. El avance lo mide el servidor (latidos del visor) y la firma solo se
 * acepta con la lectura completa.
 */
export const QualityMyReadingsPage = () => {
  const userName = useAuthStore((state) => state.user?.full_name ?? null);
  const [items, setItems] = useState<MyReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Hora de referencia de plazos y saludo: se fija en cada carga.
  const [now, setNow] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');
  const [signedOpen, setSignedOpen] = useState(false);
  const [search, setSearch] = useState('');

  const [active, setActive] = useState<MyReading | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  // Firma exprés: documento ya leído completo, solo falta la firma.
  const [signTarget, setSignTarget] = useState<MyReading | null>(null);
  const [modalSignature, setModalSignature] = useState<string | null>(null);

  // Evita repetir el aviso de "ya puedes firmar" en cada latido.
  const announcedReadRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listMyReadings());
      setNow(Date.now());
      setLoadError(null);
    } catch (error) {
      const message = getApiErrorMessage(error, 'No se pudieron cargar tus lecturas.');
      setItems([]);
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openReader = (reading: MyReading) => {
    announcedReadRef.current = reading.status === 'read';
    setSignature(null);
    setActive(reading);
  };

  const openSign = (reading: MyReading) => {
    setModalSignature(null);
    setSignTarget(reading);
  };

  const closeReader = () => {
    setActive(null);
    setSignature(null);
    void load();
  };

  // El servidor devuelve el estado recalculado en cada latido; aquí solo se
  // refleja. Nunca se calcula el avance en el cliente.
  const handleHeartbeat = useCallback(
    async (page: number) => {
      if (!active) return;
      try {
        const updated = await reportReadingProgress(active.id, page);
        setActive(updated);
        if (updated.status === 'read' && !announcedReadRef.current) {
          announcedReadRef.current = true;
          toast.success('Lectura completa. Ya puedes firmar el documento.');
        }
      } catch {
        // Un latido perdido no es crítico: el siguiente reintenta.
      }
    },
    [active],
  );

  const sign = async (readingId: number, value: string, onDone: () => void) => {
    setSigning(true);
    try {
      await signMyReading(readingId, value);
      toast.success('Documento firmado. La constancia queda en el expediente de Calidad.');
      onDone();
    } catch (error) {
      // El servidor decide si la lectura basta; su mensaje es el bueno.
      toast.error(getApiErrorMessage(error, 'No se pudo firmar el documento.'));
    } finally {
      setSigning(false);
    }
  };

  const openSignedCopy = async (reading: MyReading) => {
    try {
      const url = await getMySignedReadingUrl(reading.id);
      window.open(url, '_blank', 'noopener');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo abrir la constancia de lectura.'));
    }
  };

  const readComplete = active?.status === 'read' || active?.status === 'signed';
  const coveragePercent = active && active.pages_total > 0 ? Math.round((active.pages_seen_count / active.pages_total) * 100) : 0;
  // Páginas que aún no acumulan la permanencia mínima: sin esto, al lector le
  // toca adivinar cuál le falta en un documento largo.
  const missingPages = useMemo(() => {
    if (!active) return [];
    const seen = new Set(active.pages_seen);
    return Array.from({ length: active.pages_total }, (_, index) => index + 1).filter((page) => !seen.has(page));
  }, [active]);

  const sorted = useMemo(() => [...items].sort(compareReadings), [items]);
  const summary = useMemo(() => summarize(items), [items]);
  const next = sorted.find((reading) => groupOf(reading) === 'sign' || groupOf(reading) === 'todo') ?? null;

  const searched = sorted.filter((reading) => matchesSearch(search, reading.document_title));
  const chipOptions: Array<StatusChipOption<Filter>> = FILTERS.map((option) => ({
    value: option.value,
    label: option.label,
    tone: option.tone,
    count: searched.filter(option.test).length,
  }));
  const activeTest = FILTERS.find((option) => option.value === filter)!.test;
  const visible = searched.filter(activeTest);

  // Híbrido: lo urgente en tarjetas, el resto pendiente en agenda por plazo y
  // las firmadas en un historial plegable.
  const pendingVisible = visible.filter((reading) => groupOf(reading) !== 'signed');
  const attentionCards = pendingVisible.filter((reading) => needsAttention(reading, now)).slice(0, ATTENTION_CARDS);
  const attentionTotal = pendingVisible.filter((reading) => needsAttention(reading, now)).length;
  const cardIds = new Set(attentionCards.map((reading) => reading.id));
  const agenda = AGENDA_BUCKETS.map((bucket) => ({
    ...bucket,
    items: pendingVisible.filter((reading) => !cardIds.has(reading.id) && agendaBucketOf(reading, now) === bucket.key),
  })).filter((bucket) => bucket.items.length > 0);
  const signedVisible = visible.filter((reading) => groupOf(reading) === 'signed');
  const showSigned = signedOpen || filter === 'signed' || pendingVisible.length === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {loading && items.length === 0 && !loadError ? (
        <div className="h-56 animate-pulse rounded-[28px] bg-gradient-to-br from-teal-100 to-teal-50" aria-label="Cargando" />
      ) : null}

      {!loading && loadError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 px-5 py-8 text-center">
          <AlertTriangle className="mx-auto text-rose-500" size={28} />
          <p className="mt-2 text-sm font-medium text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 rounded-full border border-rose-300 px-4 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {!loadError && (!loading || items.length > 0) ? (
        <>
          <MyReadingsHero name={userName} summary={summary} next={next} now={now} onContinue={(reading) => (reading.status === 'read' ? openSign(reading) : openReader(reading))} />

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Por leer"
              value={summary.todo}
              hint={`${summary.inProgress} en curso`}
              icon={<BookOpen size={19} />}
              tone="bg-amber-50 text-amber-600"
              active={filter === 'todo'}
              onClick={() => setFilter('todo')}
            />
            <StatTile
              label="Por firmar"
              value={summary.sign}
              hint="Ya las leíste completas: solo falta tu firma"
              icon={<PenLine size={19} />}
              tone="bg-sky-50 text-sky-600"
              active={filter === 'sign'}
              onClick={() => setFilter('sign')}
            />
            <StatTile
              label="Vencidas"
              value={summary.expired}
              hint="El plazo terminó: pide a Calidad que lo amplíe"
              icon={<AlarmClock size={19} />}
              tone="bg-rose-50 text-rose-600"
              active={filter === 'expired'}
              onClick={() => setFilter('expired')}
            />
            <StatTile
              label="Firmadas"
              value={summary.signed}
              hint="Con constancia disponible"
              icon={<CheckCircle2 size={19} />}
              tone="bg-emerald-50 text-emerald-600"
              active={filter === 'signed'}
              onClick={() => {
                setFilter('signed');
                setSignedOpen(true);
              }}
            />
          </div>

          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-bold text-[var(--color-brand-700)]">Mis documentos</h2>
              <label className="relative ml-auto min-w-[220px] max-w-sm flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--unilabor-neutral)]" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar documento"
                  aria-label="Buscar documento"
                  className="w-full rounded-xl border border-[rgba(0,65,106,0.12)] bg-white py-2 pl-9 pr-9 text-sm text-[var(--unilabor-ink)] shadow-sm outline-none focus:border-[#0ea5a4] focus:ring-2 focus:ring-[rgba(14,165,164,0.15)]"
                />
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  title="Limpiar búsqueda"
                  aria-label="Limpiar búsqueda"
                  className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--unilabor-neutral)] hover:bg-[rgba(0,65,106,0.05)] ${search ? '' : 'invisible'}`}
                >
                  <X size={14} />
                </button>
              </label>
              <button
                type="button"
                onClick={() => void load()}
                title="Actualizar"
                aria-label="Actualizar"
                className="rounded-xl border border-[rgba(0,65,106,0.12)] bg-white p-2 text-[var(--color-brand-700)] shadow-sm hover:bg-[rgba(0,65,106,0.04)]"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            <ReadingStatusChips options={chipOptions} value={filter} onChange={setFilter} ariaLabel="Filtrar mis lecturas" />

            {visible.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[rgba(0,65,106,0.15)] bg-white/70 px-5 py-12 text-center">
                <CheckCircle2 className="mx-auto text-emerald-500" size={32} />
                <p className="mt-3 text-sm font-semibold text-[var(--color-brand-700)]">
                  {items.length === 0 ? 'No tienes documentos asignados' : 'Nada por aquí'}
                </p>
                <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">
                  {items.length === 0 ? 'Cuando Calidad te asigne un documento aparecerá aquí.' : 'Ninguna lectura coincide con el filtro o la búsqueda.'}
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {attentionCards.length > 0 ? (
                  <div className="space-y-3">
                    <SectionTitle
                      icon={<Sparkles size={16} className="text-amber-500" />}
                      title="Requiere tu atención"
                      hint={attentionTotal > attentionCards.length ? `${attentionCards.length} de ${attentionTotal}; el resto está abajo` : 'por firmar, por vencer o vencidas'}
                    />
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {attentionCards.map((reading) => (
                        <MyReadingCard
                          key={reading.id}
                          reading={reading}
                          now={now}
                          onRead={openReader}
                          onSign={openSign}
                          onOpenSignedCopy={(item) => void openSignedCopy(item)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {agenda.length > 0 ? (
                  <div className="space-y-3">
                    <SectionTitle icon={<CalendarClock size={16} className="text-[#0ea5a4]" />} title={attentionCards.length > 0 ? 'Lo demás pendiente' : 'Pendientes'} hint="por plazo" />
                    <div className="overflow-hidden rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white shadow-[0_1px_2px_rgba(11,34,53,0.04)]">
                      {agenda.map((bucket) => (
                        <div key={bucket.key}>
                          <p className="flex items-center justify-between border-b border-[rgba(0,65,106,0.06)] bg-[rgba(239,245,250,0.6)] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--unilabor-neutral)]">
                            <span>{bucket.label}</span>
                            <span className="tabular-nums">{bucket.items.length}</span>
                          </p>
                          <ul className="divide-y divide-[rgba(0,65,106,0.05)]">
                            {bucket.items.map((reading) => (
                              <MyReadingRow key={reading.id} reading={reading} now={now} onRead={openReader} onSign={openSign} />
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {signedVisible.length > 0 || filter === 'signed' ? (
                  <MyReadingsSignedTable
                    readings={signedVisible}
                    open={showSigned}
                    onToggle={() => setSignedOpen(!showSigned)}
                    onOpenSignedCopy={(item) => void openSignedCopy(item)}
                  />
                ) : null}
              </div>
            )}
          </section>
        </>
      ) : null}

      {active ? (
        <MyReadingViewerModal
          active={active}
          readComplete={readComplete}
          coveragePercent={coveragePercent}
          missingPages={missingPages}
          signature={signature}
          signing={signing}
          onClose={closeReader}
          onHeartbeat={(page) => void handleHeartbeat(page)}
          onSignatureChange={setSignature}
          onSign={() => {
            if (active && signature) void sign(active.id, signature, closeReader);
          }}
        />
      ) : null}

      {signTarget ? (
        <MyReadingSignModal
          signTarget={signTarget}
          signature={modalSignature}
          signing={signing}
          onSignatureChange={setModalSignature}
          onCancel={() => {
            setSignTarget(null);
            setModalSignature(null);
          }}
          onSign={() => {
            if (modalSignature)
              void sign(signTarget.id, modalSignature, () => {
                setSignTarget(null);
                setModalSignature(null);
                void load();
              });
          }}
        />
      ) : null}
    </div>
  );
};
