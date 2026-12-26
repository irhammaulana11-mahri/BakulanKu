'use client';

import { LogOut, Settings, Smartphone, User } from 'lucide-react';
import Link from 'next/link';

export function MerchantProfileMenu({ userName, userInitial, userContact, roleLabel, open, onToggle, onClose, onRequestLogout }: {
  userName: string;
  userInitial: string;
  userContact: string;
  roleLabel: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onRequestLogout: () => void;
}) {
  return (
                <div className="relative">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label="Menu akun lapak"
                  title="Akun Lapak"
                  onClick={() => onToggle()}
                  className="flex size-12 cursor-pointer items-center justify-center rounded-full bg-primary text-sm font-extrabold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {userInitial}
                </button>

                {open && (
                  <div
                    role="menu"
                    aria-label="Menu akun pedagang"
                    className="absolute top-full right-0 z-30 mt-2 w-64 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-md"
                  >
                    <div className="mb-1 border-b px-3 py-2.5">
                      <p className="truncate text-sm font-extrabold">{userName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {userContact}
                      </p>
                      <span className="mt-1.5 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-strong">
                        {roleLabel}
                      </span>
                    </div>
                    <Link
                      role="menuitem"
                      href="/pedagang/profil"
                      onClick={() => onClose()}
                      className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                    >
                      <User aria-hidden className="size-4 text-primary-strong" />
                      Profil Saya
                    </Link>
                    <Link
                      role="menuitem"
                      href="/pedagang/lainnya"
                      onClick={() => onClose()}
                      className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                    >
                      <Settings aria-hidden className="size-4 text-primary-strong" />
                      Pengaturan Lapak
                    </Link>
                    <Link
                      role="menuitem"
                      href="/aplikasi"
                      onClick={() => onClose()}
                      className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface"
                    >
                      <Smartphone aria-hidden className="size-4 text-primary-strong" />
                      Unduh Aplikasi
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onClose();
                        onRequestLogout();
                      }}
                      className="mt-1 flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border-t px-3 py-2 text-left text-sm font-bold text-destructive hover:bg-primary-soft/40"
                    >
                      <LogOut aria-hidden className="size-4" />
                      Keluar
                    </button>
                  </div>
                )}
                </div>
  );
}
