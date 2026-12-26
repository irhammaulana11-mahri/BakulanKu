'use client';

import { ArrowLeft, DatabaseBackup, RefreshCw, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { AdminHeaderRefresh } from './admin-shell-types';

/** The card at the top of each admin page: icon, title, description, and the Segarkan / primary action registered by the page. */
export function AdminPageHeader({ headingTitle, headingDescription, PageIcon, backHref, refreshSlot, onRefresh, onAction }: {
  headingTitle: string;
  headingDescription?: string;
  PageIcon: LucideIcon;
  backHref?: string;
  refreshSlot: AdminHeaderRefresh | null;
  onRefresh: () => void;
  onAction: () => void;
}) {
  return (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card sm:px-5 sm:py-4">
              <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3.5">
                {backHref && (
                  <Link
                    href={backHref}
                    aria-label="Kembali"
                    className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <ArrowLeft aria-hidden className="size-5" />
                  </Link>
                )}
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                  <PageIcon aria-hidden className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl font-extrabold tracking-tight break-words sm:text-2xl">{headingTitle}</h1>
                  {headingDescription && (
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">{headingDescription}</p>
                  )}
                  {refreshSlot?.note && (
                    <p className="mt-1 text-xs font-medium text-muted-foreground">{refreshSlot.note}</p>
                  )}
                </div>
              </div>
              {refreshSlot && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    loading={refreshSlot.loading}
                    onClick={onRefresh}
                    className="shrink-0 gap-2 border border-border bg-card text-foreground hover:bg-surface"
                  >
                    {!refreshSlot.loading && <RefreshCw aria-hidden className="size-4 text-primary-strong" />}
                    {refreshSlot.label ?? 'Segarkan'}
                  </Button>
                  {refreshSlot.action && (
                    <Button
                      type="button"
                      disabled={refreshSlot.action.disabled}
                      loading={refreshSlot.action.loading}
                      onClick={onAction}
                      className="shrink-0 gap-2"
                    >
                      {!refreshSlot.action.loading && <DatabaseBackup aria-hidden className="size-4" />}
                      {refreshSlot.action.label}
                    </Button>
                  )}
                </div>
              )}
            </div>
  );
}
