import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, FileClock, LayoutDashboard, RefreshCw, Users } from 'lucide-react';
import { toast } from 'react-toastify';
import { getApiErrorMessage } from '../api/service.parsers';
import { confirmAction } from '../utils/confirm';
import {
  assignReaders,
  cancelReadingAssignment,
  closeReadingPublication,
  getReaderSignedCopyUrl,
  getReadingBoard,
  getReadingPublication,
  listAssignableAreas,
  listAssignableUsers,
  listCollaboratorReadings,
  listRepublishCandidates,
  republishForNewVersion,
  type AssignReadersPayload,
} from '../api/service.api-quality-reading';
import { Pagination } from '../components/Pagination';
import { moduleVisuals } from '../components/brand/moduleVisuals';
import { ExtendReadingDeadlineModal } from '../components/quality/reading-room/ExtendReadingDeadlineModal';
import { PublishReadingModal } from '../components/quality/reading-room/PublishReadingModal';
import { ReadingPublicationDrawer } from '../components/quality/reading-room/ReadingPublicationDrawer';
import { RepublishCandidatesPanel } from '../components/quality/reading-room/RepublishCandidatesPanel';
import { ReadingCollaboratorDrawer } from '../components/quality/reading-room/board/ReadingCollaboratorDrawer';
import { ReadingCollaboratorsPanel, type SituationFilter } from '../components/quality/reading-room/board/ReadingCollaboratorsPanel';
import { ReadingDocumentsPanel } from '../components/quality/reading-room/board/ReadingDocumentsPanel';
import { ReadingOverviewPanel } from '../components/quality/reading-room/board/ReadingOverviewPanel';
import { ORIGIN_OPTIONS, sumCounts } from '../components/quality/reading-room/board/readingBoard.helpers';
import { ExpedientTabs } from '../components/rh/ExpedientTabs';
import type {
  AssignableArea,
  AssignableUser,
  CollaboratorReading,
  ReadingAssignment,
  ReadingBoard,
  ReadingBoardOrigin,
  ReadingPublication,
  RepublishCandidate,
} from '../types/models';
import { formatStamp, type ExtendTarget } from './QualityReadingRoomPage.helpers';

const PAGE_SIZE_OPTIONS = [30, 50, 70];
const QUALITY = moduleVisuals.QUALITY;

type RoomTab = 'overview' | 'collaborators' | 'documents' | 'candidates';

/**
 * Tablero de la Sala de Lectura (Calidad): de lo general (panorama y áreas) a lo
 * particular (cada colaborador y cada documento), con las acciones de gestión
 * de cada lectura: asignar, ampliar plazo, cancelar y consultar el acuse.
 */
export const QualityReadingRoomPage = () => {
  const [origin, setOrigin] = useState<ReadingBoardOrigin>('quality');
  const [board, setBoard] = useState<ReadingBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<RoomTab>('overview');
  const [areaFilter, setAreaFilter] = useState('');
  const [situationFilter, setSituationFilter] = useState<SituationFilter>('all');

  const [candidates, setCandidates] = useState<RepublishCandidate[]>([]);
  const [candidatesPage, setCandidatesPage] = useState(1);
  const [candidatesPageSize, setCandidatesPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);
  const [republishing, setRepublishing] = useState<number | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);

  // Panel de una publicación: se abre al instante (con spinner) y `detail` llega después.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detail, setDetail] = useState<{ publication: ReadingPublication; readers: ReadingAssignment[] } | null>(null);
  const [areas, setAreas] = useState<AssignableArea[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [extendTarget, setExtendTarget] = useState<ExtendTarget | null>(null);
  // Cambia tras cada ampliación para que el panel limpie la selección del lote.
  const [selectionResetKey, setSelectionResetKey] = useState(0);

  // Panel de un colaborador. El id se conserva al cerrar para no cortar la animación de salida.
  const [collaboratorId, setCollaboratorId] = useState<string | null>(null);
  const [collaboratorOpen, setCollaboratorOpen] = useState(false);
  const [collaboratorReadings, setCollaboratorReadings] = useState<CollaboratorReading[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextBoard, nextCandidates] = await Promise.all([getReadingBoard(origin), listRepublishCandidates()]);
      setBoard(nextBoard);
      // Documentos con versión nueva vigente sin publicar: se proponen, no se publican solos.
      setCandidates(nextCandidates);
      setLoadError(null);
    } catch (error) {
      const message = getApiErrorMessage(error, 'No se pudo cargar la sala de lectura.');
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [origin]);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshCollaborator = useCallback(
    async (userId: string) => {
      try {
        setCollaboratorReadings(await listCollaboratorReadings(userId, origin));
      } catch (error) {
        toast.error(getApiErrorMessage(error, 'No se pudieron consultar las lecturas del colaborador.'));
        setCollaboratorOpen(false);
      }
    },
    [origin],
  );

  // El panel del colaborador sigue al filtro de origen.
  useEffect(() => {
    if (collaboratorOpen && collaboratorId) void refreshCollaborator(collaboratorId);
  }, [collaboratorOpen, collaboratorId, refreshCollaborator]);

  const openCollaborator = (userId: string) => {
    setCollaboratorReadings(null);
    setCollaboratorId(userId);
    setCollaboratorOpen(true);
  };

  const refreshDetail = async (publicationId: number) => {
    try {
      setDetail(await getReadingPublication(publicationId));
      if (areas.length === 0 || users.length === 0) {
        const [nextAreas, nextUsers] = await Promise.all([listAssignableAreas(), listAssignableUsers()]);
        setAreas(nextAreas);
        setUsers(nextUsers);
      }
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo abrir la publicación.'));
      setDrawerOpen(false);
    }
  };

  const openDetail = (publicationId: number) => {
    setDetail(null);
    setDrawerOpen(true);
    void refreshDetail(publicationId);
  };

  /** Tras un cambio: recarga el tablero y los paneles abiertos. */
  const refreshAll = async (publicationId?: number) => {
    const tasks: Array<Promise<unknown>> = [load()];
    if (drawerOpen && detail && (publicationId === undefined || detail.publication.id === publicationId)) {
      tasks.push(refreshDetail(detail.publication.id));
    }
    if (collaboratorOpen && collaboratorId) tasks.push(refreshCollaborator(collaboratorId));
    await Promise.all(tasks);
  };

  const runAssign = async (publicationId: number, payload: AssignReadersPayload) => {
    setAssigning(true);
    try {
      const result = await assignReaders(publicationId, payload);
      // Los omitidos no son un error: ya tenían la lectura asignada o firmada.
      toast.success(
        `${result.created.length} lector(es) asignado(s).` +
          (result.skipped_user_ids.length > 0 ? ` ${result.skipped_user_ids.length} ya la tenían.` : ''),
      );
      await refreshAll(publicationId);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudieron asignar los lectores.'));
    } finally {
      setAssigning(false);
    }
  };

  // Por HTTP solo se sirve la hoja de acuse; el documento controlado nunca sale del visor.
  const handleOpenSignedCopy = async (reader: ReadingAssignment) => {
    try {
      const url = await getReaderSignedCopyUrl(reader.publication_id, reader.id);
      window.open(url, '_blank', 'noopener');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo abrir el acuse firmado.'));
    }
  };

  const handleCancelReader = async (reader: ReadingAssignment) => {
    const confirmed = await confirmAction(
      'Cancelar lectura',
      `¿Cancelar la lectura asignada a ${reader.user_name}?`,
      'Cancelar lectura',
    );
    if (!confirmed) return;

    try {
      await cancelReadingAssignment(reader.publication_id, reader.id);
      toast.success('Lectura cancelada.');
      await refreshAll(reader.publication_id);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo cancelar la lectura.'));
    }
  };

  const handleRepublish = async (candidate: RepublishCandidate) => {
    const confirmed = await confirmAction(
      'Publicar la versión nueva',
      `Se abrirá la lectura de "${candidate.new_title}" y se asignará a los ${candidate.signed_readers} lector(es) que firmaron la versión anterior. Las firmas de la versión anterior se conservan.`,
      'Publicar',
    );
    if (!confirmed) return;

    setRepublishing(candidate.publication_id);
    try {
      const result = await republishForNewVersion(candidate.publication_id);
      toast.success(`"${result.publication.title_snapshot}" publicado a ${result.created.length} lector(es).`);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo publicar la versión nueva.'));
    } finally {
      setRepublishing(null);
    }
  };

  const handleClose = async (publication: ReadingPublication) => {
    const confirmed = await confirmAction(
      'Cerrar publicación',
      `¿Cerrar la lectura de "${publication.title_snapshot}"? No se podrán asignar lectores nuevos. Las firmas ya recabadas se conservan.`,
      'Cerrar',
    );
    if (!confirmed) return;

    try {
      await closeReadingPublication(publication.id);
      toast.success('Publicación cerrada.');
      setDrawerOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo cerrar la publicación.'));
    }
  };

  const goToCollaborators = (filters: { area?: string; situation?: SituationFilter }) => {
    setAreaFilter(filters.area ?? '');
    setSituationFilter(filters.situation ?? 'all');
    setTab('collaborators');
  };

  const collaborators = useMemo(() => board?.collaborators ?? [], [board]);
  const documents = useMemo(() => board?.documents ?? [], [board]);
  const openDocuments = useMemo(() => documents.filter((doc) => doc.status === 'open'), [documents]);
  const totals = useMemo(() => sumCounts(collaborators), [collaborators]);
  const person = collaborators.find((candidate) => candidate.user_id === collaboratorId) ?? null;

  const candidatesTotalPages = Math.max(1, Math.ceil(candidates.length / candidatesPageSize));
  const candidatesCurrent = Math.min(candidatesPage, candidatesTotalPages);

  const tabs = [
    { key: 'overview', label: 'Panorama', icon: <LayoutDashboard size={15} /> },
    {
      key: 'collaborators',
      label: 'Colaboradores',
      icon: <Users size={15} />,
      badge: String(collaborators.length),
      attention: totals.expired > 0 ? ('critical' as const) : totals.due_soon > 0 ? ('warning' as const) : null,
    },
    { key: 'documents', label: 'Documentos', icon: <BookOpen size={15} />, badge: String(documents.length) },
    {
      key: 'candidates',
      label: 'Versiones nuevas',
      icon: <FileClock size={15} />,
      badge: String(candidates.length),
      attention: candidates.length > 0 ? ('warning' as const) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            className="rounded-2xl p-2.5 text-white shadow-md"
            style={{ background: `linear-gradient(135deg, ${QUALITY.from}, ${QUALITY.to})`, boxShadow: `0 10px 22px -12px ${QUALITY.glow}` }}
            aria-hidden
          >
            <BookOpen size={22} />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-[var(--color-brand-700)]">Sala de lectura</h1>
            <p className="mt-0.5 text-sm text-[var(--unilabor-neutral)]">
              Tablero de lecturas del SGC: avance general, por área, por colaborador y por documento.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-[rgba(0,65,106,0.15)] bg-white p-0.5" role="group" aria-label="Origen de las lecturas">
            {ORIGIN_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setOrigin(option.value)}
                title={option.hint}
                aria-pressed={origin === option.value}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  origin === option.value ? 'text-white' : 'text-[var(--color-brand-700)] hover:bg-[rgba(0,65,106,0.05)]'
                }`}
                style={origin === option.value ? { background: QUALITY.to } : undefined}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            title={board ? `Actualizado ${formatStamp(board.generated_at)}` : 'Actualizar'}
            className="flex items-center gap-1.5 rounded-full border border-[rgba(0,65,106,0.15)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-700)] hover:bg-[rgba(0,65,106,0.05)]"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualizar
          </button>
          <button
            type="button"
            onClick={() => setPublishOpen(true)}
            className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            style={{ background: `linear-gradient(135deg, ${QUALITY.from}, ${QUALITY.to})` }}
          >
            <BookOpen size={14} /> Publicar a lectura
          </button>
        </div>
      </header>

      <ExpedientTabs tabs={tabs} active={tab} onChange={(key) => setTab(key as RoomTab)} ariaLabel="Secciones de la sala de lectura" />

      {!loading && loadError && !board ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 px-5 py-6 text-center">
          <AlertTriangle className="mx-auto text-rose-500" size={28} />
          <p className="mt-2 text-sm font-medium text-rose-800">{loadError}</p>
        </div>
      ) : null}

      {!board && loading ? <p className="text-sm text-[var(--unilabor-neutral)]">Cargando…</p> : null}

      {board && tab === 'overview' ? (
        <ReadingOverviewPanel
          board={board}
          onOpenArea={(area) => goToCollaborators({ area })}
          onOpenSituation={(situation) => goToCollaborators({ situation })}
          onOpenCollaborator={openCollaborator}
          onOpenDocument={openDetail}
        />
      ) : null}

      {board && tab === 'collaborators' ? (
        <ReadingCollaboratorsPanel
          collaborators={collaborators}
          area={areaFilter}
          situation={situationFilter}
          onAreaChange={setAreaFilter}
          onSituationChange={setSituationFilter}
          onOpen={openCollaborator}
          referenceTime={Date.parse(board.generated_at)}
        />
      ) : null}

      {board && tab === 'documents' ? (
        <ReadingDocumentsPanel
          documents={documents}
          onOpen={openDetail}
          onExtendExpired={(publicationIds, count) => setExtendTarget({ kind: 'documents', publicationIds, count })}
          selectionResetKey={selectionResetKey}
        />
      ) : null}

      {tab === 'candidates' ? (
        <>
          <RepublishCandidatesPanel
            candidates={candidates.slice((candidatesCurrent - 1) * candidatesPageSize, candidatesCurrent * candidatesPageSize)}
            total={candidates.length}
            republishingId={republishing}
            onRepublish={(candidate) => void handleRepublish(candidate)}
          />
          {candidates.length > PAGE_SIZE_OPTIONS[0]! ? (
            <Pagination
              page={candidatesCurrent}
              totalPages={candidatesTotalPages}
              total={candidates.length}
              pageSize={candidatesPageSize}
              onPageChange={setCandidatesPage}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(size) => {
                setCandidatesPageSize(size);
                setCandidatesPage(1);
              }}
            />
          ) : null}
        </>
      ) : null}

      {publishOpen ? (
        <PublishReadingModal
          onClose={() => setPublishOpen(false)}
          onPublished={(publication) => {
            void load();
            openDetail(publication.id);
          }}
        />
      ) : null}

      <ReadingPublicationDrawer
        open={drawerOpen}
        detail={detail}
        areas={areas}
        users={users}
        assigning={assigning}
        onClose={() => setDrawerOpen(false)}
        onAssign={(payload) => {
          if (detail) void runAssign(detail.publication.id, payload);
        }}
        onCancelReader={(reader) => void handleCancelReader(reader)}
        onExtend={setExtendTarget}
        selectionResetKey={selectionResetKey}
        onOpenSignedCopy={(reader) => void handleOpenSignedCopy(reader)}
        onClosePublication={(publication) => void handleClose(publication)}
      />

      <ReadingCollaboratorDrawer
        key={collaboratorId ?? 'none'}
        open={collaboratorOpen}
        person={person}
        readings={collaboratorReadings}
        openDocuments={openDocuments}
        assigning={assigning}
        onClose={() => setCollaboratorOpen(false)}
        onAssign={(publicationId) => {
          if (collaboratorId) void runAssign(publicationId, { mode: 'users', user_ids: [collaboratorId] });
        }}
        onExtend={setExtendTarget}
        selectionResetKey={selectionResetKey}
        onCancel={(reader) => void handleCancelReader(reader)}
        onOpenSignedCopy={(reader) => void handleOpenSignedCopy(reader)}
      />

      {extendTarget ? (
        <ExtendReadingDeadlineModal
          target={extendTarget}
          onClose={() => setExtendTarget(null)}
          onExtended={() => {
            setSelectionResetKey((key) => key + 1);
            void refreshAll(
              extendTarget.kind === 'one'
                ? extendTarget.reader.publication_id
                : extendTarget.kind === 'bulk'
                  ? extendTarget.publicationId
                  : undefined,
            );
          }}
        />
      ) : null}
    </div>
  );
};
