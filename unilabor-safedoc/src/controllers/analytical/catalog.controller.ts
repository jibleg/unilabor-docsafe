import {
  assetsQuerySchema,
  branchAnalytesQuerySchema,
  idParamsSchema,
  includeInactiveQuerySchema,
  userIdParamsSchema,
  type CreateAnalyteInput,
  type CreateBranchAnalytesInput,
  type CreateLimitInput,
  type CreateSimpleCatalogInput,
  type UpdateAnalyteInput,
  type UpdateBranchAnalyteInput,
  type UpdateLimitInput,
  type UpdateSimpleCatalogInput,
} from '../../schemas/analytical/catalog.schema';
import {
  listAnalystAssignments,
  listAnalystCandidates,
  setAnalystAssignments,
  setBranchAnalyteAnalysts,
} from '../../services/analytical/analysts.service';
import {
  createBranchAnalytes,
  createLimit,
  listBranchAnalytes,
  listBranchAssets,
  listLimits,
  updateBranchAnalyte,
  updateLimit,
} from '../../services/analytical/branch-analytes.service';
import {
  createAnalyte,
  createSimpleCatalogItem,
  deleteArea,
  listAnalytes,
  listBranches,
  listSimpleCatalog,
  updateAnalyte,
  updateSimpleCatalogItem,
  type SimpleCatalogKind,
} from '../../services/analytical/catalog.service';
import type { AuthRequest } from '../../types';
import { handle, parseInput } from './analytical-http';

const includeInactive = (req: AuthRequest) => parseInput(includeInactiveQuerySchema, req.query).include_inactive === 'true';
const idOf = (req: AuthRequest) => parseInput(idParamsSchema, req.params).id;
const actor = (req: AuthRequest) => req.user!.id;

// Catalogos de apoyo -----------------------------------------------------------
export const listCatalogsController = handle(async (req) => {
  const all = includeInactive(req);
  const [areas, sources, branches] = await Promise.all([
    listSimpleCatalog('areas', all),
    listSimpleCatalog('spec_sources', all),
    listBranches(),
  ]);
  return { areas, sources, branches };
}, 'No se pudieron obtener los catalogos.');

const simpleCreate = (kind: SimpleCatalogKind) =>
  handle(
    async (req) => ({ item: await createSimpleCatalogItem(kind, req.body as CreateSimpleCatalogInput, actor(req)) }),
    'No se pudo crear el registro.',
    201,
  );
const simpleUpdate = (kind: SimpleCatalogKind) =>
  handle(
    async (req) => ({
      item: await updateSimpleCatalogItem(kind, idOf(req), req.body as UpdateSimpleCatalogInput, actor(req)),
    }),
    'No se pudo actualizar el registro.',
  );

export const createAreaController = simpleCreate('areas');
export const updateAreaController = simpleUpdate('areas');
export const deleteAreaController = handle(
  async (req) => ({ deleted: await deleteArea(idOf(req), actor(req)) }),
  'No se pudo eliminar el área.',
);
export const createSourceController = simpleCreate('spec_sources');
export const updateSourceController = simpleUpdate('spec_sources');

export const listAssetsController = handle(
  async (req) => ({ assets: await listBranchAssets(parseInput(assetsQuerySchema, req.query).branch_id) }),
  'No se pudieron obtener los equipos.',
);

// Analitos ----------------------------------------------------------------------
export const listAnalytesController = handle(
  async (req) => ({ analytes: await listAnalytes(includeInactive(req)) }),
  'No se pudieron obtener los analitos.',
);
export const createAnalyteController = handle(
  async (req) => ({ analyte: await createAnalyte(req.body as CreateAnalyteInput, actor(req)) }),
  'No se pudo crear el analito.',
  201,
);
export const updateAnalyteController = handle(
  async (req) => ({ analyte: await updateAnalyte(idOf(req), req.body as UpdateAnalyteInput, actor(req)) }),
  'No se pudo actualizar el analito.',
);

// Analitos por sucursal -------------------------------------------------------------
export const listBranchAnalytesController = handle(async (req) => {
  const query = parseInput(branchAnalytesQuerySchema, req.query);
  return { branch_analytes: await listBranchAnalytes(query.branch_id, query.include_inactive === 'true') };
}, 'No se pudieron obtener los analitos de la sucursal.');
export const createBranchAnalytesController = handle(
  async (req) => ({ branch_analytes: await createBranchAnalytes(req.body as CreateBranchAnalytesInput, actor(req)) }),
  'No se pudieron asignar los analitos.',
  201,
);
export const updateBranchAnalyteController = handle(
  async (req) => ({
    branch_analyte: await updateBranchAnalyte(idOf(req), req.body as UpdateBranchAnalyteInput, actor(req)),
  }),
  'No se pudo actualizar el analito de la sucursal.',
);

// Limites -------------------------------------------------------------------------
export const listLimitsController = handle(
  async (req) => ({ limits: await listLimits(idOf(req)) }),
  'No se pudieron obtener los limites.',
);
export const createLimitController = handle(
  async (req) => ({ limit: await createLimit(idOf(req), req.body as CreateLimitInput, actor(req)) }),
  'No se pudo registrar el limite.',
  201,
);
export const updateLimitController = handle(
  async (req) => ({ limit: await updateLimit(idOf(req), req.body as UpdateLimitInput, actor(req)) }),
  'No se pudo actualizar el limite.',
);

// Quimicos --------------------------------------------------------------------------
export const listAnalystCandidatesController = handle(
  async () => ({ analysts: await listAnalystCandidates() }),
  'No se pudieron obtener los quimicos.',
);
export const setBranchAnalyteAnalystsController = handle(
  async (req) => ({
    branch_analyte: await setBranchAnalyteAnalysts(idOf(req), (req.body as { user_ids: string[] }).user_ids, actor(req)),
  }),
  'No se pudieron asignar los quimicos.',
);
export const listAnalystAssignmentsController = handle(
  async (req) => ({
    branch_analyte_ids: await listAnalystAssignments(parseInput(userIdParamsSchema, req.params).userId),
  }),
  'No se pudieron obtener las asignaciones.',
);
export const setAnalystAssignmentsController = handle(
  async (req) => ({
    branch_analyte_ids: await setAnalystAssignments(
      parseInput(userIdParamsSchema, req.params).userId,
      (req.body as { branch_analyte_ids: number[] }).branch_analyte_ids,
      actor(req),
    ),
  }),
  'No se pudieron guardar las asignaciones.',
);
