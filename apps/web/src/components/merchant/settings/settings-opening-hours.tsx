import { SwitchField } from '@/components/ui/form-controls';
import { TextField } from '@/components/ui/text-field';
import { DAYS, type SettingsForm as Form } from '@/lib/store/settings';
import { cn } from '@/lib/utils';

/** Show opening hours, the open days, and the opening and closing time. */
export function OpeningHoursSection({ form, change }: { form: Form; change: (values: Partial<Form>) => void }) {
  return (
    <div className="space-y-3 border-t pt-5">
      <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
        Jadwal Buka Lapak
      </p>
      <SwitchField
        label="Tampilkan jam buka"
        checked={form.showHours}
        onChange={(showHours) => change({ showHours })}
      />

      {form.showHours && (
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface/50 p-4">
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-foreground">Hari buka</legend>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 sm:gap-2">
              {DAYS.map((name, index) => {
                const day = index + 1;
                const on = form.days.includes(day);
                return (
                  <label
                    key={name}
                    className={cn(
                      'relative flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition-colors sm:text-sm',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      on
                        ? 'border-primary bg-primary-soft/80 text-primary-strong shadow-xs'
                        : 'border-border bg-card text-foreground hover:bg-surface',
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label={name}
                      checked={on}
                      onChange={() => change({ days: on ? form.days.filter((d) => d !== day) : [...form.days, day] })}
                      className="absolute -inset-px cursor-pointer appearance-none rounded-xl opacity-0"
                    />
                    {name}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              subtle
              type="time"
              label="Buka jam"
              value={form.open}
              onChange={(event) => change({ open: event.target.value })}
            />
            <TextField
              subtle
              type="time"
              label="Tutup jam"
              value={form.close}
              onChange={(event) => change({ close: event.target.value })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
