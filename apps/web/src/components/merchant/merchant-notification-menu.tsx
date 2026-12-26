'use client';

import { Bell, HelpCircle } from 'lucide-react';
import Link from 'next/link';

export function MerchantNotificationMenu({ count, open, onToggle, onClose }: {
  count: number;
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
                  aria-label={`${count} notifikasi pesanan baru`}
                  title="Notifikasi"
                  className="relative flex size-12 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Bell aria-hidden className="size-4 text-foreground" />
                  {count > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-[10px] leading-none font-extrabold tabular-nums text-primary-foreground">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </button>

                {open && (
                  <div
                    role="region"
                    aria-label="Notifikasi pedagang"
                    className="absolute right-0 z-30 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border bg-popover p-4 text-popover-foreground shadow-md"
                  >
                    <div className="mb-2 flex items-center justify-between border-b pb-2">
                      <p className="text-sm font-extrabold">Notifikasi</p>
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
                          href="/pedagang/pesanan"
                          onClick={() => onClose()}
                          className="flex min-h-11 items-center justify-between rounded-xl bg-surface px-3 py-2 transition-colors hover:bg-primary-soft/50"
                        >
                          <span className="font-medium">Pesanan baru</span>
                          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-primary-strong">
                            {count}
                          </span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/bantuan"
                          onClick={() => onClose()}
                          className="flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 py-2 font-medium transition-colors hover:bg-primary-soft/50"
                        >
                          <HelpCircle aria-hidden className="size-4 text-primary-strong" />
                          <span>Pusat Bantuan</span>
                        </Link>
                      </li>
                    </ul>
                  </div>
                )}
                </div>
  );
}
