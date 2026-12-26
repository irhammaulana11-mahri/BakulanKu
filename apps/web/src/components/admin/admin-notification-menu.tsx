'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import type { AdminNotifications } from './admin-shell-types';

/** The bell button and its dropdown of waiting items. */
export function AdminNotificationMenu({ notifications, totalAlerts, open, onToggle, onClose }: {
  notifications: AdminNotifications;
  totalAlerts: number;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  return (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => onToggle()}
                  aria-expanded={open}
                  aria-label={`${totalAlerts > 99 ? '99+' : totalAlerts} notifikasi admin`}
                  title="Notifikasi"
                  className="relative flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Bell aria-hidden className="size-4 text-foreground" />
                  {totalAlerts > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-[10px] leading-none font-extrabold tabular-nums text-primary-foreground">
                      {totalAlerts > 99 ? '99+' : totalAlerts}
                    </span>
                  )}
                </button>

                {open && (
                  <div
                    role="region"
                    aria-label="Daftar notifikasi admin"
                    className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border bg-card p-4 shadow-md"
                  >
                    <div className="mb-2 flex items-center justify-between border-b pb-2">
                      <p className="text-sm font-extrabold">Pusat Notifikasi</p>
                      <button
                        type="button"
                        onClick={() => onClose()}
                        className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                      >
                        Tutup
                      </button>
                    </div>
                    <ul className="space-y-2 text-sm">
                      <li>
                        <Link
                          href="/admin/verifikasi"
                          onClick={() => onClose()}
                          className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                        >
                          <span className="font-medium">Pendaftaran menunggu</span>
                          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-primary-strong">
                            {notifications.waitingRegistrations}
                          </span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/admin/permohonan"
                          onClick={() => onClose()}
                          className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                        >
                          <span className="font-medium">Permohonan paket menunggu</span>
                          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-primary-strong">
                            {notifications.waitingPlanRequests}
                          </span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/admin/toko"
                          onClick={() => onClose()}
                          className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                        >
                          <span className="font-medium">Masa coba berakhir (7 hari)</span>
                          <span className="rounded-full bg-chip px-2 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
                            {notifications.trialsEndingSoon}
                          </span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/admin/audit"
                          onClick={() => onClose()}
                          className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                        >
                          <span className="font-medium">Percobaan ditolak hari ini</span>
                          <span className="rounded-full bg-chip px-2 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
                            {notifications.refusedToday}
                          </span>
                        </Link>
                      </li>
                    </ul>
                  </div>
                )}
              </div>
  );
}
