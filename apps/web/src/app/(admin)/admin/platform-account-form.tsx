'use client';

import { BANK_NAMES } from '@bakulanku/shared';
import { RotateCcw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { WhyFields } from '@/components/admin/billing-sheets';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { digitsOnly } from '@/lib/login';
import { newWhy, platformAccountBody, whyErrors, type Why } from '@/lib/admin/billing';
import { emptyBankForm, formOf, type BankForm } from '@/lib/store/bank-account';
import { isAccessLost } from './access';
import { PlatformAccountAside } from './platform-account-summary';

export function PlatformAccountForm({ initial, onAccessLost }: { initial: ResponseOf<'getPlatformBankAccount'>; onAccessLost: (error: unknown) => void }) {
  const [account, setAccount] = useState(initial);
  const [form, setForm] = useState<BankForm>(() => (initial.configured ? formOf(initial) : emptyBankForm));
  const [why, setWhy] = useState<Why>(newWhy);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<BankForm>) => { setForm((f) => ({ ...f, ...patch })); setError(undefined); setSaved(false); };

  const baseline = account.configured ? formOf(account) : emptyBankForm;
  const isDirty =
    form.bankName !== baseline.bankName
    || form.accountHolder !== baseline.accountHolder
    || form.accountNumber !== baseline.accountNumber
    || code.length > 0;

  function resetChanges() {
    setForm(account.configured ? formOf(account) : emptyBankForm);
    setWhy(newWhy());
    setCode('');
    setErrors({});
    setError(undefined);
    setSaved(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaved(false);
    setError(undefined);
    const found = whyErrors(why);
    setErrors(found);
    const result = platformAccountBody(form, why, code);
    if (found.ticket || found.reason) return;
    if ('error' in result) return setError(result.error);
    setSaving(true);
    setError(undefined);
    // A code works once: whatever the answer, the next try needs the next one.
    setCode('');
    try {
      const next = await api.request('changePlatformBankAccount', { body: result.body });
      setAccount(next);
      setForm(formOf(next));
      setWhy(newWhy());
      setSaved(true);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-6 lg:col-span-7">
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Detail Rekening Bank</h2>
            <p className="text-xs text-muted-foreground">Rekening tujuan transfer untuk pembayaran tagihan langganan toko.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SearchDropdown
              label="Bank"
              value={form.bankName}
              disabled={saving}
              placeholder="Pilih bank"
              searchPlaceholder="Cari bank…"
              onChange={(val) => set({ bankName: val })}
              options={BANK_NAMES.map((name) => ({ value: name, label: name }))}
            />
            <TextField subtle label="Atas nama" autoComplete="off" disabled={saving} value={form.accountHolder} onChange={(event) => set({ accountHolder: event.target.value })} />
          </div>

          <TextField
            subtle
            label="Nomor rekening"
            inputMode="numeric"
            autoComplete="off"
            disabled={saving}
            value={form.accountNumber}
            hint={account.configured ? 'Ketik ulang nomor lengkapnya. Nomor lama tidak ditampilkan.' : undefined}
            onChange={(event) => set({ accountNumber: event.target.value })}
          />
        </section>

        <section className="space-y-4 border-t pt-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Verifikasi Keamanan &amp; Audit</h2>
            <p className="text-xs text-muted-foreground">Perubahan rekening tercatat di log audit dan membutuhkan kode authenticator baru.</p>
          </div>

          <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />

          <TextField
            subtle
            label="Kode authenticator yang baru"
            inputMode="numeric"
            autoComplete="one-time-code"
            disabled={saving}
            value={code}
            hint="6 angka dari aplikasi authenticator. Tiap kode hanya berlaku sekali."
            onChange={(event) => { setCode(digitsOnly(event.target.value)); setError(undefined); }}
          />
        </section>

        <FormError message={error} />

        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:items-center">
            <Button type="submit" loading={saving} className="w-full sm:w-auto">
              Simpan rekening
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
              <NoticeBadge message="Rekening penerima tersimpan dan tercatat di audit." onDismiss={() => setSaved(false)} />
            ) : (
              <p className="text-xs text-muted-foreground">
                {isDirty ? 'Ada perubahan yang belum disimpan.' : 'Data rekening sudah sinkron.'}
              </p>
            )}
          </div>
        </div>
      </form>

      <PlatformAccountAside account={account} />
    </div>
  );
}
