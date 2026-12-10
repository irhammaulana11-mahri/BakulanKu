'use client';

import { canUse, GRANTABLE_PERMISSIONS } from '@bakulanku/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { emptyStaffForm, GRANT_LABEL, sameGrants, staffBody, type StaffForm, type StaffGrants, type StaffList, type StaffMember } from '@/lib/store/staff';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { UpgradeHint } from '../upgrade-hint';

function Switches({ grants, onChange }: { grants: StaffGrants; onChange: (next: StaffGrants) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {GRANTABLE_PERMISSIONS.map((permission) => (
        <SwitchField key={permission} label={GRANT_LABEL[permission].label} description={GRANT_LABEL[permission].description}
          checked={grants[permission]} onChange={(on) => onChange({ ...grants, [permission]: on })} />
      ))}
    </div>
  );
}

function AddForm({ onAdded, onCancel }: { onAdded: (member: StaffMember) => void; onCancel: () => void }) {
  const { store } = useMerchantStore();
  const [form, setForm] = useState<StaffForm>(emptyStaffForm);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { formRef.current?.querySelector('input')?.focus(); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setError('');
    const result = staffBody(form);
    if ('error' in result) return setErrors({ [result.field]: result.error });
    setErrors({});
    setSending(true);
    let member: StaffMember | undefined;
    try {
      // If a code is needed, the api client asks for it and sends this same request again.
      member = await api.request('addStaff', { params: { storeId: store.storeId }, body: result.body });
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setSending(false);
    if (member) onAdded(member);
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <TextField label="Nama karyawan" value={form.name} autoComplete="off" error={errors.name}
        onChange={(event) => { setForm({ ...form, name: event.target.value }); setErrors({}); setError(''); }} />
      <TextField label="Nomor WhatsApp" type="tel" inputMode="tel" autoComplete="off" value={form.phone} error={errors.phone}
        hint="Karyawan masuk dengan nomor ini. Kami kirim pesan pemberitahuan ke nomor itu."
        onChange={(event) => { setForm({ ...form, phone: event.target.value }); setErrors({}); setError(''); }} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Boleh melakukan apa</legend>
        <p className="text-sm text-muted-foreground">Melihat dan memproses pesanan sudah termasuk. Batalkan pesanan, koreksi kas, dan rekening hanya untuk pemilik.</p>
        <Switches grants={form.grants} onChange={(grants) => setForm({ ...form, grants })} />
      </fieldset>
      <p className="text-sm text-muted-foreground">Menambah karyawan meminta kode WhatsApp.</p>
      <FormError message={error} />
      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" className="flex-1" disabled={sending} onClick={onCancel}>Batal</Button>
        <Button type="submit" size="lg" className="flex-1" loading={sending}>Tambah karyawan</Button>
      </div>
    </form>
  );
}

function Row({ member, onChanged, onRemoved }: { member: StaffMember; onChanged: (next: StaffMember) => void; onRemoved: (userId: string) => void }) {
  const { store } = useMerchantStore();
  const [open, setOpen] = useState(false);
  const [grants, setGrants] = useState(member.grants);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove'>();
  const [error, setError] = useState('');
  const params = { storeId: store.storeId, staffUserId: member.userId };
  const card = useRef<HTMLLIElement>(null);
  const panel = useRef<HTMLFieldSetElement>(null);
  const confirmBox = useRef<HTMLDivElement>(null);
  // The button that was pressed is replaced by another view of the card: focus goes to what opened, or back to the card.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    (removing ? confirmBox.current : open ? panel.current : card.current)?.focus();
  }, [open, removing]);
  const show = (next: { open?: boolean; removing?: boolean }) => {
    moved.current = true;
    setError('');
    if (next.open !== undefined) setOpen(next.open);
    if (next.removing !== undefined) setRemoving(next.removing);
  };

  async function save() {
    setBusy('save');
    setError('');
    try {
      const next = await api.request('changeStaff', { params, body: { grants } });
      moved.current = true;
      onChanged(next);
      setOpen(false);
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(undefined);
  }

  async function remove() {
    setBusy('remove');
    setError('');
    try {
      await api.request('removeStaff', { params });
      onRemoved(member.userId);
      return;
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(undefined);
  }

  const allowed = GRANTABLE_PERMISSIONS.filter((permission) => member.grants[permission]).map((permission) => GRANT_LABEL[permission].label);
  return (
    <li ref={card} tabIndex={-1} className="flex flex-col gap-2 rounded-lg border bg-card p-3 outline-none">
      <div>
        <p className="font-bold">{member.name}</p>
        <p className="text-sm text-muted-foreground">{member.phone}</p>
        <p className="text-sm">{allowed.length ? `Tambahan izin: ${allowed.join(', ')}` : 'Izin dasar saja'}</p>
      </div>
      {open && (
        <fieldset ref={panel} tabIndex={-1} className="flex flex-col gap-2 outline-none">
          <legend className="sr-only">Izin {member.name}</legend>
          <Switches grants={grants} onChange={setGrants} />
        </fieldset>
      )}
      <FormError message={error} />
      {removing ? (
        <div ref={confirmBox} tabIndex={-1} role="group" aria-label={`Cabut ${member.name}`} className="flex flex-col gap-2 outline-none">
          <p className="font-semibold">Cabut {member.name}? Aksesnya hilang saat itu juga. Riwayat pesanan dan kas tetap ada. Meminta kode WhatsApp.</p>
          <div className="flex gap-3">
            <Button type="button" variant="outline" size="lg" className="flex-1" disabled={busy !== undefined} onClick={() => show({ removing: false })}>Batal</Button>
            <Button type="button" variant="destructive" size="lg" className="flex-1" loading={busy === 'remove'} onClick={remove}>Cabut</Button>
          </div>
        </div>
      ) : open ? (
        <div className="flex gap-3">
          <Button type="button" variant="outline" size="lg" className="flex-1" disabled={busy !== undefined} onClick={() => { setGrants(member.grants); show({ open: false }); }}>Batal</Button>
          <Button type="button" size="lg" className="flex-1" loading={busy === 'save'} disabled={sameGrants(grants, member.grants)} onClick={save}>Simpan izin</Button>
        </div>
      ) : (
        <div className="flex gap-3">
          <Button type="button" variant="outline" size="lg" className="flex-1" aria-label={`Atur izin ${member.name}`} onClick={() => show({ open: true })}>Atur izin</Button>
          <Button type="button" variant="ghost" size="lg" className="flex-1" aria-label={`Cabut ${member.name}`} onClick={() => show({ removing: true })}>Cabut</Button>
        </div>
      )}
    </li>
  );
}

function Loaded({ initial }: { initial: StaffList }) {
  const { store } = useMerchantStore();
  const [data, setData] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  // A removed card or a closed form takes the focused button with it: land on the summary, not on the page top.
  useEffect(() => { if (touched.current) top.current?.focus(); }, [adding, notice]);
  const act = <T,>(fn: (value: T) => void) => (value: T) => { touched.current = true; fn(value); };
  const available = canUse('employees', storePlan(store));
  const full = data.items.length >= data.limit;

  return (
    <div ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      {!available && (
        <UpgradeHint feature="employees" title="Akun karyawan">Karyawan bisa membantu memproses pesanan dengan izin yang Anda atur.</UpgradeHint>
      )}
      {notice && <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">{notice}</p>}
      {data.items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {data.items.map((member) => (
            <Row key={member.userId} member={member}
              onChanged={act((next: StaffMember) => { setNotice(`Izin ${next.name} disimpan.`); setData((now) => ({ ...now, items: now.items.map((item) => (item.userId === next.userId ? next : item)) })); })}
              onRemoved={act((userId: string) => { setNotice(`${member.name} dicabut aksesnya.`); setData((now) => ({ ...now, items: now.items.filter((item) => item.userId !== userId) })); })} />
          ))}
        </ul>
      )}
      {available && data.items.length === 0 && !adding && <p className="rounded-lg border bg-card p-3">Belum ada karyawan. Anda masih memakai toko sendiri.</p>}
      {available && adding && (
        <AddForm onCancel={() => { touched.current = true; setAdding(false); }}
          onAdded={act((member: StaffMember) => { setData((now) => ({ ...now, items: [...now.items, member] })); setNotice(`${member.name} ditambahkan. ${member.name} bisa masuk dengan nomor WhatsApp-nya.`); setAdding(false); })} />
      )}
      {available && !adding && (full
        ? <p className="text-sm text-muted-foreground">Jumlah karyawan sudah sampai batas paket ({data.limit}). Cabut seorang karyawan atau naikkan paket.</p>
        : <Button type="button" variant="outline" size="lg" onClick={() => { setNotice(''); setAdding(true); }}>Tambah karyawan</Button>)}
      {available && <p className="text-sm text-muted-foreground">{data.items.length} dari {data.limit} karyawan.</p>}
    </div>
  );
}

export function StaffSection() {
  const { store } = useMerchantStore();
  const list = useLoad((signal) => api.request('listStaff', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (list.data) return <Loaded key={store.storeId} initial={list.data} />;
  if (list.error) return <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />;
  return <StatusBlock kind="loading" title="Memuat karyawan…" />;
}
