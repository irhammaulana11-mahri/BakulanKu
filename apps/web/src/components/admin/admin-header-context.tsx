'use client';

import { createContext, useContext, useEffect } from 'react';
import type { AdminHeaderRefresh } from './admin-shell-types';

export const AdminHeaderContext = createContext<{
  setRefresh: (slot: AdminHeaderRefresh | null) => void;
  refreshRef: { current: (() => void) | null };
  actionRef: { current: (() => void) | null };
}>({
  setRefresh: () => {},
  refreshRef: { current: null },
  actionRef: { current: null },
});

/** Registers a Segarkan button, optional primary action, and subtitle note in the AdminShell page header. */
export function useAdminRefresh({ onRefresh, loading = false, note, label, action }: AdminHeaderRefresh) {
  const { setRefresh, refreshRef, actionRef } = useContext(AdminHeaderContext);
  refreshRef.current = onRefresh;
  actionRef.current = action?.onClick ?? null;

  const actionLabel = action?.label;
  const actionDisabled = action?.disabled;
  const actionLoading = action?.loading;

  useEffect(() => {
    setRefresh({
      onRefresh,
      loading,
      note,
      label,
      action: actionLabel
        ? {
            label: actionLabel,
            onClick: () => actionRef.current?.(),
            disabled: actionDisabled,
            loading: actionLoading,
          }
        : undefined,
    });
    return () => setRefresh(null);
  }, [loading, note, label, actionLabel, actionDisabled, actionLoading, setRefresh, actionRef]);
}
