'use client';

import { BANK_NAMES } from '@bakulanku/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { FieldShell, inputClass, SelectField } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { bankBody, emptyBankForm, formOf, type BankAccount, type BankForm } from '@/lib/store/bank-account';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

const BANK_OPTIONS = [{ value: '', label: 'Pilih bank' }, ...BANK_NAMES.map((name) => ({ value: name, label: name }))];

function Editor({ account, onSaved, onCancel }: { account: BankAccount; onSaved: (next: BankAccount) => void; onCancel: () => void }) {
  const { store } = useMerchantStore();
  const [form, setForm] = useState<BankForm>(() => (account.configured ? formOf(account) : emptyBankForm));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  // The button that opened the form is gone: keyboard and screen reader users land on the first field.
  useEffect(() => { formRef.current?.querySelector('select')?.focus(); }, []);

  const change = (values: Partial<BankForm>) => { setForm((now) => ({ ...now, ...values })); setError(''); };

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = bankBody(form);
    if ('error' in result) return setError(result.error);
    setSending(true);
    setError('');
    let next: BankAccount | undefined;
    try {
      // If a code is needed, the api client asks for it and sends this same request again.
      next = await api.request('changeBankAccount', { params: { storeId: store.storeId }, body: result.body });
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setSending(false);
    if (next) onSaved(next);
  }

  return (
    <form ref={formRef} onSubmit={save} noValidate className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <SelectField label="Bank" value={form.bankName} onChange={(bankName) => change({ bankName })} options={BANK_OPTIONS} />
      <FieldShell label="Nomor rekening" hint={account.configured ? 'Ketik ulang nomor lengkapnya. Nomor lama tidak ditampilkan demi keamanan.' : undefined}>
        {({ id, describedBy }) => (
          <input id={id} type="text" aria-describedby={describedBy} inputMode="numeric" autoComplete="off" value={form.accountNumber}
            onChange={(event) => change({ accountNumber: event.target.value })} className={inputClass} />
        )}
      </FieldShell>
      <FieldShell label="Nama pemilik rekening">
        {({ id, describedBy }) => (
          <input id={id} type="text" aria-describedby={describedBy} autoComplete="off" value={form.accountHolder}
            onChange={(event) => change({ accountHolder: event.target.value })} className={inputClass} />
        )}
      </FieldShell>
      <p className="text-sm text-muted-foreground">
        Mengganti rekening meminta kode WhatsApp, dan perangkat lain yang sedang masuk dengan akun Anda akan keluar otomatis.
      </p>
      <FormError message={error} />
      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" className="flex-1" onClick={onCancel}>Batal</Button>
        <Button type="submit" size="lg" className="flex-1" loading={sending}>Simpan rekening</Button>
      </div>
    </form>
  );
}

function Summary({ account, canChange }: { account: BankAccount; canChange: boolean }) {
  const [editing, setEditing] = useState(false);
  const [data, setData] = useState(account);
  const [saved, setSaved] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const leftEditor = useRef(false);
  // Back from the form: put focus on the summary, so it does not fall to the top of the page.
  useEffect(() => { if (!editing && leftEditor.current) top.current?.focus(); }, [editing]);

  if (editing && canChange) {
    const close = () => { leftEditor.current = true; setEditing(false); };
    return <Editor account={data} onCancel={close} onSaved={(next) => { setData(next); setSaved(true); close(); }} />;
  }
  return (
    <div ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      {data.configured ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border bg-card p-3">
          <dt className="text-sm font-semibold text-muted-foreground">Bank</dt><dd className="font-semibold">{data.bankName}</dd>
          <dt className="text-sm font-semibold text-muted-foreground">Nomor</dt><dd className="font-semibold">{data.accountNumberMasked}</dd>
          <dt className="text-sm font-semibold text-muted-foreground">Atas nama</dt><dd className="font-semibold">{data.accountHolder}</dd>
        </dl>
      ) : (
        <p className="rounded-lg border bg-card p-3">Rekening belum diisi.</p>
      )}
      {saved && (
        <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">
          Rekening disimpan. Perangkat lain keluar otomatis demi keamanan.
        </p>
      )}
      <p className="text-sm text-muted-foreground">Rekening ini belum ditampilkan ke pembeli dan belum dipakai untuk pembayaran apa pun.</p>
      {canChange && (
        <Button type="button" variant="outline" size="lg" onClick={() => { setSaved(false); setEditing(true); }}>
          {data.configured ? 'Ubah rekening' : 'Isi rekening'}
        </Button>
      )}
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
