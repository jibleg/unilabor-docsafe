import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArrowUpRight, BookOpen, ChevronRight, FileCheck2, FileText, FolderOpen, PauseCircle, PenLine, Tags, type LucideIcon } from 'lucide-react';
import { getDocumentStats, listDocumentsPaginated } from '../api/service';
import { getReadingBoard, listMyReadings } from '../api/service.api-quality-reading';
import { ReadingRoomSnapshot } from '../components/quality/dashboard/ReadingRoomSnapshot';
import { QualityDashboardHero } from '../components/quality/dashboard/QualityDashboardHero';
import { STATUS_DISPLAY, byLastUpdate, formatDocDate, viewerUrlFor } from '../components/quality/documents/documentDisplay';
import { SecureViewerModal } from '../components/quality/documents/SecureViewerModal';
import { sumCounts } from '../components/quality/reading-room/board/readingBoard.helpers';
import { QualityStatTile } from '../components/quality/ui/QualityStatTile';
import { qCard, qChip, qualityGradient, rise } from '../components/quality/ui/qualityStyles';
import { useAuthStore } from '../store/useAuthStore';
import type { Document, DocumentStats, MyReading, ReadingStatusCounts } from '../types/models';
import { useHasPermission } from '../utils/permissions';
import { hasAnyRole } from '../utils/roles';

interface Shortcut {
  to: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}

const OPEN_READING = new Set(['pending', 'in_progress', 'read']);

/** Panel de Calidad con datos reales: documentos, Sala de lectura y lecturas propias. */
export const DashboardHome = () => {
  const userName = useAuthStore((state) => state.user?.full_name ?? null);
  const userRole = useAuthStore((state) => state.user?.role);
  const isManager = hasAnyRole(userRole, ['ADMIN', 'EDITOR']);
  const canSeeDocuments = useHasPermission('QUALITY.DOCUMENTS.READ');
  const canManageReadings = useHasPermission('QUALITY.READING.MANAGE');
  const canReadOwn = useHasPermission('QUALITY.SELF.READING');
  const canEditCategories = useHasPermission('QUALITY.CATEGORIES.WRITE');

  const [stats, setStats] = useState<DocumentStats | null>(null);
  const [recent, setRecent] = useState<Document[] | null>(null);
  const [availableDocs, setAvailableDocs] = useState(0);
  const [readingCounts, setReadingCounts] = useState<{ counts: ReadingStatusCounts; people: number } | null>(null);
  const [myReadings, setMyReadings] = useState<MyReading[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Cada bloque es independiente: si uno falla, los demás se muestran igual.
    await Promise.allSettled([
      ...(canSeeDocuments
        ? [
            getDocumentStats().then((value) => setStats(value)),
            listDocumentsPaginated({}, { page: 1, limit: 8 }).then((result) => {
              setRecent([...result.data].sort(byLastUpdate));
              setAvailableDocs(result.pagination.total);
            }),
          ]
        : []),
      canManageReadings
        ? getReadingBoard('quality').then((board) => {
            const people = board.collaborators.filter((person) => person.counts.total > 0);
            setReadingCounts({ counts: sumCounts(people), people: people.length });
          })
        : Promise.resolve(),
      canReadOwn ? listMyReadings().then((value) => setMyReadings(value)) : Promise.resolve(),
    ]).finally(() => setLoading(false));
  }, [canSeeDocuments, canManageReadings, canReadOwn]);

  useEffect(() => {
    void load();
  }, [load]);

  const myOpen = useMemo(() => (myReadings ?? []).filter((item) => OPEN_READING.has(item.status)).length, [myReadings]);
  const myExpired = useMemo(() => (myReadings ?? []).filter((item) => item.status === 'expired').length, [myReadings]);
  const closeViewer = useCallback(() => setViewerUrl(null), []);

  const shortcuts: Shortcut[] = [
    ...(canSeeDocuments ? [{ to: '/quality/documents', label: 'Repositorio', hint: 'Consulta y publica documentos', icon: FolderOpen }] : []),
    ...(canManageReadings ? [{ to: '/quality/reading-room', label: 'Sala de lectura', hint: 'Avance y plazos de lectura', icon: BookOpen }] : []),
    ...(canReadOwn ? [{ to: '/quality/my-readings', label: 'Mis lecturas', hint: 'Lee y firma tus documentos', icon: PenLine }] : []),
    ...(canEditCategories ? [{ to: '/quality/categories', label: 'Categorías', hint: 'Áreas de clasificación', icon: Tags }] : []),
  ];

  return (
    <div className="space-y-6">
      <QualityDashboardHero userName={userName} activeDocuments={canSeeDocuments ? (stats?.active ?? availableDocs) : null} loading={loading}
        onRefresh={() => {
          setLoading(true);
          void load();
        }}
      />

      {canSeeDocuments && isManager && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <QualityStatTile icon={FileCheck2} label="Vigentes" value={stats?.active ?? 0} tone="emerald" hint="Disponibles para consulta" index={1} />
          <QualityStatTile icon={PauseCircle} label="Inactivos" value={stats?.inactive ?? 0} tone="slate" hint="Retirados temporalmente" index={2} />
          <QualityStatTile icon={Archive} label="Derogados" value={stats?.superseded ?? 0} tone="amber" hint="Versiones sustituidas" index={3} />
        </div>
      )}

      <div className={`grid gap-5 ${canSeeDocuments ? 'xl:grid-cols-[minmax(0,1fr)_380px]' : ''}`}>
        {canSeeDocuments && <section className={`${qCard} myv-rise overflow-hidden xl:self-start`} style={{ animationDelay: '260ms' }}>
          <div className="flex items-center justify-between px-5 pb-3 pt-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/10 text-teal-700 ring-1 ring-teal-600/15">
                <FileText size={16} />
              </span>
              Actualizados recientemente
            </h2>
            <Link to="/quality/documents" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50">
              Ver repositorio <ChevronRight size={14} />
            </Link>
          </div>
          {recent === null ? (
            <ul className="divide-y divide-slate-100 px-2 pb-3">
              {Array.from({ length: 5 }, (_, index) => (
                <li key={index} className="flex animate-pulse items-center gap-3 px-3 py-3">
                  <span className="h-9 w-9 rounded-xl bg-slate-200/70" />
                  <span className="h-3.5 flex-1 rounded bg-slate-200/70" />
                </li>
              ))}
            </ul>
          ) : recent.length === 0 ? (
            <p className="px-5 pb-8 pt-4 text-sm text-slate-500">No hay documentos para mostrar.</p>
          ) : (
            <ul className="px-2 pb-2">
              {recent.map((doc, index) => {
                const status = STATUS_DISPLAY[doc.status] ?? STATUS_DISPLAY.active;
                return (
                  <li key={doc.id} className="myv-rise" style={rise(index, 320, 55)}>
                    <button
                      type="button"
                      onClick={() => setViewerUrl(viewerUrlFor(doc.filename))}
                      className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition duration-200 hover:bg-teal-50/60"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-600/10 transition duration-300 group-hover:scale-110 group-hover:-rotate-3">
                        <FileText size={17} strokeWidth={1.7} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800">{doc.title}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {doc.category_name || 'Sin área'} · {formatDocDate(doc.publish_date || doc.updated_at || doc.created_at)}
                        </span>
                      </span>
                      <span className={`${qChip} hidden sm:inline-flex ${status.chip}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                        {status.label}
                      </span>
                      <ArrowUpRight size={16} className="shrink-0 text-slate-300 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-teal-600" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>}

        <div className="space-y-5">
          {canManageReadings && <ReadingRoomSnapshot counts={readingCounts?.counts ?? null} people={readingCounts?.people ?? 0} delay={320} />}

          {canReadOwn && (
            <Link
              to="/quality/my-readings"
              className="myv-rise q-sheen group relative block overflow-hidden rounded-2xl p-5 text-white transition duration-300 hover:-translate-y-0.5"
              style={{ background: qualityGradient(140), animationDelay: '380ms' }}
            >
              <span className="q-aurora pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-cyan-200/30 blur-2xl" aria-hidden />
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
                <PenLine size={14} /> Mis lecturas
              </p>
              {myReadings === null ? (
                <p className="mt-2 h-8 w-24 animate-pulse rounded bg-white/20" />
              ) : (
                <>
                  <p className="mt-2 text-3xl font-semibold tabular-nums">{myOpen}</p>
                  <p className="text-sm text-white/80">
                    {myOpen === 0 ? (myExpired > 0 ? 'Sin lecturas activas por ahora.' : 'Estás al día con tus lecturas.') : `documento${myOpen === 1 ? '' : 's'} por leer y firmar`}
                  </p>
                  {myExpired > 0 && (
                    <p className="mt-3 inline-flex rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-white/25">
                      {myExpired} vencida{myExpired === 1 ? '' : 's'}: pide a Calidad que amplíe el plazo
                    </p>
                  )}
                </>
              )}
              <ArrowUpRight size={18} className="absolute right-4 top-4 text-white/70 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" />
            </Link>
          )}

          {shortcuts.length > 0 && <section className={`${qCard} myv-rise p-3`} style={{ animationDelay: '440ms' }}>
            <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Accesos rápidos</p>
            <ul>
              {shortcuts.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="group flex items-center gap-3 rounded-xl px-2 py-2 transition duration-200 hover:bg-teal-50/60">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm transition duration-300 group-hover:scale-110 group-hover:-rotate-6"
                      style={{ background: qualityGradient() }}
                    >
                      <item.icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-800">{item.label}</span>
                      <span className="block truncate text-xs text-slate-500">{item.hint}</span>
                    </span>
                    <ChevronRight size={16} className="text-slate-300 transition duration-300 group-hover:translate-x-1 group-hover:text-teal-600" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>}
        </div>
      </div>

      <SecureViewerModal fileUrl={viewerUrl} onClose={closeViewer} />
    </div>
  );
};
