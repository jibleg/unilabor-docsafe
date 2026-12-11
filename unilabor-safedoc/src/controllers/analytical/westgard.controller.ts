import { idParamsSchema } from '../../schemas/analytical/catalog.schema';
import type { CreateWestgardPolicyInput, UpdateWestgardPolicyInput } from '../../schemas/analytical/westgard.schema';
import {
  createWestgardPolicy,
  listWestgardPolicies,
  updateWestgardPolicy,
} from '../../services/analytical/westgard.service';
import { handle, parseInput } from './analytical-http';

export const listWestgardPoliciesController = handle(
  async () => ({ policies: await listWestgardPolicies() }),
  'No se pudieron obtener las reglas de control.',
);
export const createWestgardPolicyController = handle(
  async (req) => ({ policy: await createWestgardPolicy(req.body as CreateWestgardPolicyInput, req.user!.id) }),
  'No se pudo registrar la version de reglas.',
  201,
);
export const updateWestgardPolicyController = handle(
  async (req) => ({
    policy: await updateWestgardPolicy(
      parseInput(idParamsSchema, req.params).id,
      req.body as UpdateWestgardPolicyInput,
      req.user!.id,
    ),
  }),
  'No se pudo actualizar la version de reglas.',
);
