/** Plan upgrade requests: the owner's side and the platform admin's side. The handlers live in `plan-request-*.ts`. */
import type { Database } from '@bakulanku/db';
import type { Handler } from './auth';
import { adminPlanRequestHandlers } from './plan-request-admin';
import { merchantPlanRequestHandlers } from './plan-request-merchant';
import type { PlanRequestDeps } from './plan-request-support';

export type { PlanRequestDeps } from './plan-request-support';

export function planRequestHandlers(deps: PlanRequestDeps & { db: Database }): Record<string, Handler> {
  return { ...merchantPlanRequestHandlers(deps), ...adminPlanRequestHandlers(deps) };
}
