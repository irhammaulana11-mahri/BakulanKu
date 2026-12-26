'use client';

import { useEffect, useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, errorMessage } from '@/lib/api';
import { emptyStaffForm, sameGrants, type StaffGrants, type StaffMember } from '@/lib/store/staff';
import { useMerchantStore } from '../merchant-store';
import { Switches } from './staff-switches';

export function EditStaffDrawer({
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
