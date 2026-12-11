'use client';

import { apiSchema } from '@bakulanku/shared';
import { Globe, Landmark, MessageCircle, Tag } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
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

type Settings = { supportPhone: string | null; appName: string | null; description: string | null; picEmail: string | null };
type FieldErrors = Partial<Record<keyof Settings, string>>;

/** What the public footer and help links show. Public: no personal data belongs here. */
function ProfileForm({ initial, onAccessLost }: { initial: Settings; onAccessLost: (error: unknown) => void }) {
  const [phone, setPhone] = useState(initial.supportPhone ?? '');
  const [appName, setAppName] = useState(initial.appName ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [email, setEmail] = useState(initial.picEmail ?? '');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const edited = <T,>(set: (value: T) => void) => (value: T) => { set(value); setSaved(false); };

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

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-4 lg:col-span-7">
        <TextField
          subtle
          label="Nama aplikasi"
          hint="Tampil di footer. Kosongkan untuk memakai “BakulanKu”."
          optional
          autoComplete="off"
          maxLength={60}
          value={appName}
          error={fieldErrors.appName}
          disabled={saving}
          onChange={(event) => edited(setAppName)(event.target.value)}
        />
        <TextAreaField
          label="Deskripsi singkat (boleh dikosongkan)"
          hint="Satu atau dua kalimat di footer, 10 sampai 200 huruf. Kosongkan untuk memakai kalimat bawaan."
          maxLength={200}
          value={description}
          error={fieldErrors.description}
          disabled={saving}
          onChange={(event) => edited(setDescription)(event.target.value)}
        />
        <TextField
          subtle
          label="Email PIC"
          hint="Alamat email penanggung jawab untuk pertanyaan. Tampil ke semua pengunjung: pakai email kerja, bukan pribadi."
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
          hint="Dipakai untuk tombol “Chat WhatsApp”, “Daftar lewat WhatsApp”, dan bantuan. Kosongkan untuk menyembunyikannya."
          autoComplete="off"
          optional
          value={phone}
          error={fieldErrors.supportPhone}
          disabled={saving}
          onChange={(event) => edited(setPhone)(event.target.value)}
        />
        <FormError message={formError} />
        <div>
          <Button type="submit" loading={saving}>Simpan</Button>
        </div>
        <NoticeBadge message={saved ? 'Profil & footer tersimpan.' : undefined} onDismiss={() => setSaved(false)} />
      </form>

      <aside aria-label="Pratinjau footer" className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border bg-surface p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pratinjau Footer Publik</p>
          <p className="mt-2 text-lg font-extrabold">{appName.trim() || 'BakulanKu'}</p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {description.trim() || 'Digitalisasi lapak pasar: terima pesanan lewat link toko, dan catat uang masuk dan keluar dengan rapi.'}
          </p>
          <div className="mt-4 space-y-1 border-t pt-3 text-xs text-muted-foreground">
            <p>Email PIC: <strong className="text-foreground">{email.trim() || 'Belum diisi'}</strong></p>
            <p>WhatsApp PIC: <strong className="text-foreground">{phone.trim() || 'Disembunyikan'}</strong></p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Semua perubahan di sini tampil langsung ke pengunjung pada footer halaman utama, halaman bantuan, dan halaman masuk/daftar.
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

const SETTINGS_TABS: AdminTabItem<SettingsTab>[] = [
  { id: 'profil', label: 'Profil & Footer', icon: Globe },
  { id: 'paket', label: 'Harga Paket', icon: Tag },
  { id: 'rekening', label: 'Rekening Penerima', icon: Landmark },
  { id: 'whatsapp', label: 'WhatsApp Gateway', icon: MessageCircle },
];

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
        <div className="overflow-x-auto pb-1">
          <AdminTabs
            ariaLabel="Bagian pengaturan platform"
            value={tab}
            onChange={setTab}
            items={SETTINGS_TABS}
          />
        </div>
        <WaGateways onAccessLost={onAccessLost} />
      </div>
    );
  }

  if (data) {
    return (
      <div className="space-y-6">
        <div className="overflow-x-auto pb-1">
          <AdminTabs
            ariaLabel="Bagian pengaturan platform"
            value={tab}
            onChange={setTab}
            items={SETTINGS_TABS}
          />
        </div>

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
