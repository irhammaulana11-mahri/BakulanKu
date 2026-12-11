'use client';

import { BANK_NAMES } from '@bakulanku/shared';
import { Pencil, Plus } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { bankBody, emptyBankForm, formOf, type BankAccount, type BankForm } from '@/lib/store/bank-account';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

function BankEditorDrawer({
  open,
  onOpenChange,
  account,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: BankAccount;
  onSaved: (next: BankAccount) => void;
}) {
  const { store } = useMerchantStore();
  const formId = useId();
  const [form, setForm] = useState<BankForm>(() => (account.configured ? formOf(account) : emptyBankForm));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(account.configured ? formOf(account) : emptyBankForm);
      setError('');
    }
  }, [open, account]);

  const change = (values: Partial<BankForm>) => {
    setForm((now) => ({ ...now, ...values }));
    setError('');
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = bankBody(form);
    if ('error' in result) return setError(result.error);
    setSending(true);
    setError('');
    try {
      const next = await api.request('changeBankAccount', { params: { storeId: store.storeId }, body: result.body });
      onSaved(next);
      onOpenChange(false);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !sending && onOpenChange(next)}
      title={account.configured ? 'Ubah rekening toko' : 'Tambah rekening toko'}
      subtitle="Rekening ini tercatat untuk administrasi lapak Anda."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={sending}
            onClick={() => onOpenChange(false)}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Batal
          </Button>
          <Button type="submit" form={formId} loading={sending}>
            Simpan rekening
          </Button>
        </div>
      )}
    >
      <form id={formId} onSubmit={save} noValidate className="flex flex-col gap-4">
        <SelectField
          subtle
          label="Bank"
          value={form.bankName}
          onChange={(event) => change({ bankName: event.target.value })}
        >
          <option value="">Pilih bank</option>
          {BANK_NAMES.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </SelectField>

        <TextField
          subtle
          label="Nomor rekening"
          inputMode="numeric"
          autoComplete="off"
          hint={account.configured ? 'Ketik ulang nomor lengkapnya. Nomor lama tidak ditampilkan demi keamanan.' : undefined}
          value={form.accountNumber}
          onChange={(event) => change({ accountNumber: event.target.value })}
        />

        <TextField
          subtle
          label="Nama pemilik rekening"
          autoComplete="off"
          value={form.accountHolder}
          onChange={(event) => change({ accountHolder: event.target.value })}
        />

        <p className="rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
          Mengganti rekening meminta verifikasi kode WhatsApp, dan perangkat lain yang sedang masuk dengan akun Anda akan keluar otomatis.
        </p>

        <FormError message={error} />
      </form>
    </PreviewDrawer>
  );
}

function Summary({ account, canChange }: { account: BankAccount; canChange: boolean }) {
  const [editing, setEditing] = useState(false);
  const [data, setData] = useState(account);
  const [saved, setSaved] = useState(false);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge
        message={saved ? 'Rekening disimpan. Perangkat lain keluar otomatis demi keamanan.' : undefined}
        onDismiss={() => setSaved(false)}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5">
        <div className="flex items-center gap-2.5">
          <h3 className="text-base font-extrabold">Rekening Tujuan</h3>
          <Badge tone={data.configured ? 'success' : 'neutral'}>
            {data.configured ? 'Tersimpan' : 'Belum diisi'}
          </Badge>
        </div>

        {canChange && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => { setSaved(false); setEditing(true); }}
            className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
          >
            {data.configured ? <Pencil aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
            {data.configured ? 'Ubah' : 'Tambah rekening'}
          </Button>
        )}
      </div>

      {data.configured ? (
        <dl className="divide-y">
          <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
            <dt className="text-sm text-muted-foreground">Bank</dt>
            <dd className="text-sm font-bold text-foreground">{data.bankName}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sm text-muted-foreground">Nomor rekening</dt>
            <dd className="text-sm font-extrabold tabular-nums text-foreground">{data.accountNumberMasked}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
            <dt className="text-sm text-muted-foreground">Atas nama</dt>
            <dd className="text-right text-sm font-bold text-foreground">{data.accountHolder}</dd>
          </div>
        </dl>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">
          Belum ada rekening yang tersimpan untuk lapak ini.
        </p>
      )}

      <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
        Rekening ini belum ditampilkan ke pembeli dan belum dipakai untuk pembayaran otomatis apa pun.
      </p>

      <BankEditorDrawer
        open={editing}
        onOpenChange={setEditing}
        account={data}
        onSaved={(next) => {
          setData(next);
          setSaved(true);
        }}
      />
    </div>
  );
}

export function BankAccountSection() {
  const { store } = useMerchantStore();
  const account = useLoad((signal) => api.request('getBankAccount', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (account.data) return <Summary key={store.storeId} account={account.data} canChange={store.permissions.includes('rekening.ubah')} />;
  if (account.error) return <ErrorBlock error={account.error} onRetry={account.reload} retrying={account.loading} />;
  return <StatusBlock kind="loading" title="Memuat rekening…" />;
}
