'use client';

import { GRANTABLE_PERMISSIONS } from '@bakulanku/shared';
import { SlidersHorizontal, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { GRANT_LABEL, type StaffMember } from '@/lib/store/staff';

export function StaffTable({ items, onEdit, onRemove }: {
  items: StaffMember[];
  onEdit: (member: StaffMember) => void;
  onRemove: (member: StaffMember) => void;
}) {
  return (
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
          {items.map((member) => {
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
                      onClick={() => onEdit(member)}
                    >
                      <SlidersHorizontal aria-hidden className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Cabut ${member.name}`}
                      title="Cabut akses"
                      onClick={() => onRemove(member)}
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
  );
}

export function StaffCards({ items, onEdit, onRemove }: {
  items: StaffMember[];
  onEdit: (member: StaffMember) => void;
  onRemove: (member: StaffMember) => void;
}) {
  return (
    <ul className="divide-y">
      {items.map((member) => {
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
                onClick={() => onEdit(member)}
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
                onClick={() => onRemove(member)}
                className="text-destructive"
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
