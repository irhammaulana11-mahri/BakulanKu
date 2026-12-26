'use client';

import { canUse } from '@bakulanku/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { type StaffList, type StaffMember } from '@/lib/store/staff';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { UpgradeHint } from '../upgrade-hint';
import { AddStaffDrawer } from './staff-add-drawer';
import { EditStaffDrawer } from './staff-edit-drawer';
import { StaffTable, StaffCards } from './staff-list';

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
          <StaffTable items={data.items} onEdit={setEditingMember} onRemove={(member) => { setRemoveError(''); setRemovingMember(member); }} />
        ) : (
          <StaffCards items={data.items} onEdit={setEditingMember} onRemove={(member) => { setRemoveError(''); setRemovingMember(member); }} />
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
