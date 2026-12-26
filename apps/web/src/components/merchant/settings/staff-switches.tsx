'use client';

import { GRANTABLE_PERMISSIONS } from '@bakulanku/shared';
import { SwitchField } from '@/components/ui/form-controls';
import { GRANT_LABEL, type StaffGrants } from '@/lib/store/staff';

export function Switches({ grants, onChange }: { grants: StaffGrants; onChange: (next: StaffGrants) => void }) {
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
