'use client';

import { apiSchema } from '@bakulanku/shared';
import { Eye, Globe, Landmark, Mail, MessageCircle, RotateCcw, Tag, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { PlanPricesSettings, PlatformAccountSettings } from './billing-settings';
import { isAccessLost } from './access';
import { WaGateways } from './wa-gateways';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';

type Settings = { supportPhone: string | null; appName: string | null; description: string | null; picEmail: string | null };
type FieldErrors = Partial<Record<keyof Settings, string>>;

/** What the public footer and help links show. Public: no personal data belongs here. */
function ProfileForm({ initial, onAccessLost }: { initial: Settings; onAccessLost: (error: unknown) => void }) {
  const [baseline, setBaseline] = useState<Settings>(initial);
  const [phone, setPhone] = useState(initial.supportPhone ?? '');
  const [appName, setAppName] = useState(initial.appName ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [email, setEmail] = useState(initial.picEmail ?? '');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const edited = <T,>(set: (value: T) => void) => (value: T) => { set(value); setSaved(false); };

  const isDirty =
    phone !== (baseline.supportPhone ?? '')
    || appName !== (baseline.appName ?? '')
    || description !== (baseline.description ?? '')
    || email !== (baseline.picEmail ?? '');

  function resetChanges() {
    setPhone(baseline.supportPhone ?? '');
    setAppName(baseline.appName ?? '');
    setDescription(baseline.description ?? '');
    setEmail(baseline.picEmail ?? '');
    setFieldErrors({});
    setFormError(undefined);
    setSaved(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    setFormError(undefined);
    const typed = { phone: phone.trim(), appName: appName.trim(), description: description.trim(), email: email.trim() };
    const parsed = apiSchema.platformSettingsBody.safeParse({
      supportPhone: typed.phone || null, appName: typed.appName || null, description: typed.description || null, picEmail: typed.email || null,
    });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) errors[issue.path[0] as keyof Settings] ??= MESSAGES[issue.path[0] as keyof Settings];
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const result = await api.request('savePlatformSettings', { body: parsed.data });
      setBaseline(result);
      setPhone(result.supportPhone ?? '');
      setAppName(result.appName ?? '');
      setDescription(result.description ?? '');
      setEmail(result.picEmail ?? '');
      setSaved(true);
    } catch (error) {
      if (isAccessLost(error)) onAccessLost(error);
      else setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const displayName = appName.trim() || 'BakulanKu';
  const displayDescription = description.trim() || 'Digitalisasi lapak dan toko kecil: terima pesanan lewat link toko, dan catat uang masuk dan keluar dengan rapi.';

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-6 lg:col-span-7">
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Identitas Platform</h2>
            <p className="text-xs text-muted-foreground">Nama dan ringkasan layanan yang tampil di footer publik.</p>
          </div>
          <TextField
            subtle
            label="Nama aplikasi"
            hint="Kosongkan untuk memakai nama bawaan “BakulanKu”."
            optional
            autoComplete="off"
            maxLength={60}
            value={appName}
            error={fieldErrors.appName}
            disabled={saving}
            onChange={(event) => edited(setAppName)(event.target.value)}
          />
          <div className="space-y-1">
            <div className="flex items-center justify-end">
              <span className="text-xs font-medium tabular-nums text-muted-foreground">{description.length}/200 huruf</span>
            </div>
            <TextAreaField
              label="Deskripsi singkat (boleh dikosongkan)"
              hint="Satu atau dua kalimat di footer (10–200 huruf). Kosongkan untuk memakai kalimat bawaan."
              maxLength={200}
              value={description}
              error={fieldErrors.description}
              disabled={saving}
              onChange={(event) => edited(setDescription)(event.target.value)}
            />
          </div>
        </section>

        <section className="space-y-4 border-t pt-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Kontak Bantuan Publik</h2>
            <p className="text-xs text-muted-foreground">Gunakan kontak resmi layanan. Jangan masukkan nomor atau email pribadi.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              subtle
              label="Email PIC"
              hint="Email kerja penanggung jawab."
              type="email"
              inputMode="email"
              autoComplete="off"
              optional
              maxLength={120}
              value={email}
              error={fieldErrors.picEmail}
              disabled={saving}
              onChange={(event) => edited(setEmail)(event.target.value)}
            />
            <PhoneField
              subtle
              label="Nomor WhatsApp PIC"
              hint="Untuk tombol Chat WA & bantuan."
              autoComplete="off"
              optional
              value={phone}
              error={fieldErrors.supportPhone}
              disabled={saving}
              onChange={(event) => edited(setPhone)(event.target.value)}
            />
          </div>
        </section>

        <FormError message={formError} />

        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:items-center">
            <Button type="submit" loading={saving} className="w-full sm:w-auto">
              Simpan pengaturan
            </Button>
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                disabled={saving}
                onClick={resetChanges}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Batalkan perubahan
              </Button>
            )}
          </div>
          <div className="min-h-6 sm:text-right">
            {saved ? (
              <NoticeBadge message="Profil & footer tersimpan." onDismiss={() => setSaved(false)} />
            ) : (
              <p className="text-xs text-muted-foreground">
                {isDirty ? 'Ada perubahan yang belum disimpan.' : 'Pengaturan footer sudah sinkron.'}
              </p>
            )}
          </div>
        </div>
      </form>

      <aside aria-label="Pratinjau footer" className="space-y-3 lg:sticky lg:top-6 lg:col-span-5">
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex items-center justify-between gap-2 border-b bg-surface/80 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Eye className="size-4 text-muted-foreground" aria-hidden="true" />
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pratinjau Footer</p>
            </div>
            <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-bold text-success-strong">
              Langsung
            </span>
          </div>

          <div className="space-y-4 bg-surface/40 p-5">
            <div>
              <p className="text-lg font-extrabold text-foreground">{displayName}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{displayDescription}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-4 text-xs sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-bold text-foreground">Tautan</p>
                <ul className="space-y-1 text-muted-foreground">
                  <li>Cara kerja</li>
                  <li>Bantuan</li>
                  <li>Syarat &amp; Ketentuan</li>
                </ul>
              </div>
              <div className="space-y-1.5">
                <p className="font-bold text-foreground">Hubungi Kami</p>
                <div className="space-y-1.5 text-muted-foreground">
                  <p className="flex items-center gap-1.5 truncate">
                    <MessageCircle className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
                    <span className="truncate font-medium text-foreground">{phone.trim() || 'Disembunyikan'}</span>
                  </p>
                  <p className="flex items-center gap-1.5 truncate">
                    <Mail className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
                    <span className="truncate font-medium text-foreground">{email.trim() || 'Belum diisi'}</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-[11px] text-muted-foreground">
              <span>© 2026 {displayName}</span>
              <span>Lapak Digital</span>
            </div>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Semua perubahan di sini tampil langsung ke pengunjung pada footer halaman utama, bantuan, dan masuk/daftar.
        </p>
      </aside>
    </div>
  );
}

const MESSAGES: Record<keyof Settings, string> = {
  supportPhone: 'Nomor WhatsApp tidak valid',
  appName: 'Nama aplikasi 2 sampai 60 huruf',
  description: 'Deskripsi 10 sampai 200 huruf',
  picEmail: 'Alamat email tidak valid',
};

type SettingsTab = 'profil' | 'paket' | 'rekening' | 'whatsapp';

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: LucideIcon }[] = [
  { id: 'profil', label: 'Profil & Footer', icon: Globe },
  { id: 'paket', label: 'Harga Paket', icon: Tag },
  { id: 'rekening', label: 'Rekening Penerima', icon: Landmark },
  { id: 'whatsapp', label: 'WhatsApp Gateway', icon: MessageCircle },
];

function SettingsTabs({ value, onChange }: { value: SettingsTab; onChange: (next: SettingsTab) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Bagian pengaturan platform"
      className="flex w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
    >
      {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={cn(
              'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:flex-initial sm:text-sm',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              active
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-surface hover:text-foreground',
            )}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SettingsForm({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [tab, setTab] = useState<SettingsTab>('profil');
  const { data, error, loading, reload } = useLoad(() => api.request('getPlatformSettings'), 'platform-settings');
  const accessLost = isAccessLost(error);
  useEffect(() => { if (accessLost) onAccessLost(error); }, [accessLost, error, onAccessLost]);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'profil' || param === 'paket' || param === 'rekening' || param === 'whatsapp') {
      setTab(param);
    }
  }, []);

  if (tab === 'whatsapp') {
    return (
      <div className="space-y-6">
        <SettingsTabs value={tab} onChange={setTab} />
        <WaGateways onAccessLost={onAccessLost} />
      </div>
    );
  }

  if (data) {
    return (
      <div className="space-y-6">
        <SettingsTabs value={tab} onChange={setTab} />

        {tab === 'profil' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <ProfileForm initial={data} onAccessLost={onAccessLost} />
          </div>
        )}
        {tab === 'paket' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <PlanPricesSettings onAccessLost={onAccessLost} />
          </div>
        )}
        {tab === 'rekening' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <PlatformAccountSettings onAccessLost={onAccessLost} />
          </div>
        )}
      </div>
    );
  }
  if (error && !accessLost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengaturan…" />;
}
