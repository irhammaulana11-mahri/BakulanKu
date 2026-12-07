import { canUse, type Feature, type StorePlan } from '@bakulanku/shared';
import type { ReactNode } from 'react';

/** UI side of plan gating. The API enforces the same rule; this only decides what to show. */
export function FeatureGate({ feature, store, children, upgrade }: {
  feature: Feature;
  store: StorePlan;
  children: ReactNode;
  upgrade: ReactNode;
}) {
  return canUse(feature, store) ? children : upgrade;
}
