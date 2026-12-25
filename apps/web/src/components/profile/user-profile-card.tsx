'use client';

import { Lock, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ProfileSection } from '@/components/profile/profile-section';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';

type UserData = ResponseOf<'getMe'>['user'];

/** Settings-row card for updating the signed-in user's display name while keeping the phone read-only. */
export function UserProfileCard({
  user,
  roleLabel,
  onUpdated,
}: {
  user: UserData;
  roleLabel: string;
  onUpdated?: (next: UserData) => void;
}) {
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const initial = (name.trim() || user.name).charAt(0).toUpperCase() || 'U';
  const isDirty = name.trim() !== user.name.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setFeedback({ tone: 'error', message: 'Nama minimal 2 huruf.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await api.request('updateMe', { body: { name: trimmed } });
      setName(updated.name);
      setFeedback({ tone: 'success', message: 'Nama profil Anda berhasil disimpan.' });
      onUpdated?.(updated);
    } catch (failure) {
      setFeedback({ tone: 'error', message: errorMessage(failure) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <NoticeBadge
        message={feedback?.message}
        tone={feedback?.tone === 'error' ? 'error' : 'success'}
        onDismiss={() => setFeedback(null)}
      />

      <ProfileSection
        title="Identitas Akun"
        description="Nama tampilan Anda di portal BakulanKu. Nomor WhatsApp menjadi identitas login dan tidak dapat diubah di sini."
        meta={(
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success-strong">
            <ShieldCheck aria-hidden className="size-3.5" />
            WhatsApp terverifikasi
          </span>
        )}
      >
        <div className="mb-5 flex items-center gap-3.5 border-b pb-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-base font-extrabold text-primary-foreground shadow-xs"
          >
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-base font-extrabold">{user.name}</p>
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-extrabold text-primary-strong">
                {roleLabel}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{user.phone}</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Nama lengkap"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder="Masukkan nama Anda"
              required
            />

            <div className="space-y-1.5">
              <label htmlFor="profile-phone" className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Lock aria-hidden className="size-3.5 text-muted-foreground" />
                <span>Nomor WhatsApp</span>
              </label>
              <input
                id="profile-phone"
                type="text"
                readOnly
                disabled
                value={user.phone}
                className="h-12 w-full cursor-not-allowed rounded-xl border border-border bg-surface px-3.5 text-sm font-medium text-muted-foreground opacity-80"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setName(user.name)}
                className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
              >
                <RotateCcw aria-hidden className="size-4" />
                Reset
              </Button>
            )}
            <Button type="submit" loading={saving} disabled={!isDirty} className="w-full gap-2 sm:w-auto">
              <Save aria-hidden className="size-4" />
              Simpan Profil
            </Button>
          </div>
        </form>
      </ProfileSection>
    </>
  );
}
