'use client';

import { canUse, GRANTABLE_PERMISSIONS } from '@bakulanku/shared';
import { Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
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
        <SwitchField
          key={permission}
          label={GRANT_LABEL[permission].label}
          description={GRANT_LABEL[permission].description}
          checked={grants[permission]}
          onChange={(on) => onChange({ ...grants, [permission]: on })}
        />
      ))}
    </div>
  );
}

function AddStaffDrawer({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (member: StaffMember) => void;
}) {
  const { store } = useMerchantStore();
  const formId = useId();
  const [form, setForm] = useState<StaffForm>(emptyStaffForm);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(emptyStaffForm);
      setErrors({});
      setError('');
    }
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setError('');
    const result = staffBody(form);
    if ('error' in result) return setErrors({ [result.field]: result.error });
    setErrors({});
    setSending(true);
    try {
      const member = await api.request('addStaff', { params: { storeId: store.storeId }, body: result.body });
      onAdded(member);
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
      title="Tambah karyawan"
      subtitle="Karyawan masuk menggunakan nomor WhatsApp yang didaftarkan."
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
            Tambah karyawan
          </Button>
        </div>
      )}
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          subtle
          label="Nama karyawan"
          value={form.name}
          autoComplete="off"
          error={errors.name}
          onChange={(event) => {
            setForm({ ...form, name: event.target.value });
            setErrors({});
            setError('');
          }}
        />
        <TextField
          subtle
          label="Nomor WhatsApp"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={form.phone}
          error={errors.phone}
          hint="Karyawan masuk dengan nomor ini. Kami kirim pesan pemberitahuan ke nomor itu."
          onChange={(event) => {
            setForm({ ...form, phone: event.target.value });
            setErrors({});
            setError('');
          }}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-foreground">Izin tambahan</legend>
          <p className="text-xs text-muted-foreground">
            Melihat dan memproses pesanan sudah termasuk. Batalkan pesanan, koreksi kas, dan rekening hanya untuk pemilik.
          </p>
          <Switches grants={form.grants} onChange={(grants) => setForm({ ...form, grants })} />
        </fieldset>
        <p className="rounded-xl bg-surface p-3 text-xs text-muted-foreground">
          Menambah karyawan meminta verifikasi kode WhatsApp.
        </p>
        <FormError message={error} />
      </form>
    </PreviewDrawer>
  );
}

function EditStaffDrawer({
  member,
  onClose,
  onChanged,
}: {
  member: StaffMember | null;
  onClose: () => void;
  onChanged: (next: StaffMember) => void;
}) {
  const { store } = useMerchantStore();
  const [grants, setGrants] = useState<StaffGrants>(() => member?.grants ?? emptyStaffForm().grants);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (member) {
      setGrants(member.grants);
      setError('');
    }
  }, [member]);

  async function save() {
    if (!member) return;
    setSaving(true);
    setError('');
    try {
      const next = await api.request('changeStaff', {
        params: { storeId: store.storeId, staffUserId: member.userId },
        body: { grants },
      });
      onChanged(next);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PreviewDrawer
      open={member !== null}
      onOpenChange={(next) => !next && !saving && onClose()}
      title={member ? `Atur izin · ${member.name}` : 'Atur izin'}
      subtitle={member?.phone}
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={onClose}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Batal
          </Button>
          <Button
            type="button"
            loading={saving}
            disabled={!member || sameGrants(grants, member.grants)}
            onClick={() => void save()}
          >
            Simpan izin
          </Button>
        </div>
      )}
    >
      {member && (
        <div className="flex flex-col gap-4">
          <Switches grants={grants} onChange={setGrants} />
          <FormError message={error} />
        </div>
      )}
    </PreviewDrawer>
  );
}

function Loaded({ initial }: { initial: StaffList }) {
  const { store } = useMerchantStore();
  const wide = useWide();
  const [data, setData] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [removingMember, setRemovingMember] = useState<StaffMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [notice, setNotice] = useState('');

  const available = canUse('employees', storePlan(store));
  const full = data.items.length >= data.limit;

  async function confirmRemove() {
    if (!removingMember) return;
    setRemoving(true);
    setRemoveError('');
    try {
      await api.request('removeStaff', {
        params: { storeId: store.storeId, staffUserId: removingMember.userId },
      });
      const removedName = removingMember.name;
      const removedId = removingMember.userId;
      setData((now) => ({ ...now, items: now.items.filter((item) => item.userId !== removedId) }));
      setNotice(`${removedName} dicabut aksesnya.`);
      setRemovingMember(null);
    } catch (failure) {
      setRemoveError(errorMessage(failure));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-4">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      {!available && (
        <UpgradeHint feature="employees" title="Akun karyawan">
          Karyawan bisa membantu memproses pesanan dengan izin yang Anda atur.
        </UpgradeHint>
      )}

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-4">
          <div>
            <h3 className="text-base font-extrabold">Daftar Karyawan</h3>
            {available && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {data.items.length} dari {data.limit} slot karyawan terpakai.
              </p>
            )}
          </div>
          {available && (
            full ? (
              <Badge tone="outline">Batas paket tercapai</Badge>
            ) : (
              <Button type="button" onClick={() => { setNotice(''); setAdding(true); }} className="gap-1.5">
                <Plus aria-hidden className="size-4" />
                Tambah karyawan
              </Button>
            )
          )}
        </div>

        {data.items.length === 0 ? (
          <div className="p-5">
            <StatusBlock
              kind="empty"
              title="Belum ada karyawan"
              description="Anda masih mengelola toko sendiri. Tambah karyawan untuk membantu memproses pesanan."
            />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar karyawan toko</caption>
              <thead className="border-b bg-surface">
                <tr>
                  <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Karyawan</th>
                  <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Izin tambahan</th>
                  <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((member) => {
                  const allowed = GRANTABLE_PERMISSIONS
                    .filter((permission) => member.grants[permission])
                    .map((permission) => GRANT_LABEL[permission].label);
                  return (
                    <tr key={member.userId} className="transition-colors hover:bg-surface/80">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-foreground">{member.name}</p>
                        <p className="text-xs tabular-nums text-muted-foreground">{member.phone}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        {allowed.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {allowed.map((label) => (
                              <Badge key={label} tone="neutral">{label}</Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Izin dasar saja</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Atur izin ${member.name}`}
                            title="Atur izin"
                            onClick={() => setEditingMember(member)}
                          >
                            <SlidersHorizontal aria-hidden className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Cabut ${member.name}`}
                            title="Cabut akses"
                            onClick={() => { setRemoveError(''); setRemovingMember(member); }}
                            className="text-destructive"
                          >
                            <Trash2 aria-hidden className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {data.items.map((member) => {
              const allowed = GRANTABLE_PERMISSIONS
                .filter((permission) => member.grants[permission])
                .map((permission) => GRANT_LABEL[permission].label);
              return (
                <li key={member.userId} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-foreground">{member.name}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">{member.phone}</p>
                    </div>
                  </div>
                  {allowed.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {allowed.map((label) => (
                        <Badge key={label} tone="neutral">{label}</Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Izin dasar saja</p>
                  )}
                  <div className="flex items-center justify-end gap-2 border-t pt-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setEditingMember(member)}
                      className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
                    >
                      <SlidersHorizontal aria-hidden className="size-4" />
                      Atur izin
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Cabut ${member.name}`}
                      onClick={() => { setRemoveError(''); setRemovingMember(member); }}
                      className="text-destructive"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <FormError message={removeError} />

      <AddStaffDrawer
        open={adding}
        onOpenChange={setAdding}
        onAdded={(member) => {
          setData((now) => ({ ...now, items: [...now.items, member] }));
          setNotice(`${member.name} ditambahkan. ${member.name} bisa masuk dengan nomor WhatsApp-nya.`);
        }}
      />

      <EditStaffDrawer
        member={editingMember}
        onClose={() => setEditingMember(null)}
        onChanged={(next) => {
          setData((now) => ({ ...now, items: now.items.map((item) => (item.userId === next.userId ? next : item)) }));
          setNotice(`Izin ${next.name} disimpan.`);
        }}
      />

      <ConfirmDialog
        open={removingMember !== null}
        title={removingMember ? `Cabut akses ${removingMember.name}?` : 'Cabut akses karyawan?'}
        description="Aksesnya hilang saat itu juga. Riwayat pesanan dan kas tetap tersimpan. Meminta verifikasi kode WhatsApp."
        confirmLabel="Ya, cabut akses"
        cancelLabel="Batal"
        tone="destructive"
        loading={removing}
        onCancel={() => setRemovingMember(null)}
        onConfirm={() => void confirmRemove()}
      />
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
