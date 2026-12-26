import { PLAN_LABELS, TRIAL_DAYS, type Plan } from '@bakulanku/shared';
import { Check, Minus } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PlanPrice } from '@/components/plan-price';
import { PLAN_COMPARISON, type ComparisonCell } from '@/content/plans';

const PLANS: readonly Plan[] = ['pemula', 'pedagang', 'juragan'];

function Cell({ value }: { value: ComparisonCell }) {
  if (value === true) return <><Check aria-hidden className="mx-auto size-5 text-success-strong" /><span className="sr-only">Ya</span></>;
  if (value === false) return <><Minus aria-hidden className="mx-auto size-5 text-muted-foreground" /><span className="sr-only">Tidak</span></>;
  return <span className="font-semibold">{value}</span>;
}

/** The three plans side by side, for screens from tablet width up. A phone gets the cards of the same plans instead. */
export function PlanComparison() {
  return (
    <div className="hidden overflow-hidden rounded-3xl border bg-card shadow-card md:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">Perbandingan paket {PLANS.map((plan) => PLAN_LABELS[plan]).join(', ')}</caption>
        <colgroup><col className="w-[34%]" /><col /><col /><col /></colgroup>
        <thead>
          <tr className="border-b">
            <td className="p-5" />
            {PLANS.map((plan) => (
              <th key={plan} scope="col" className={`p-5 text-center align-bottom ${plan === 'pedagang' ? 'bg-primary-soft' : ''}`}>
                <span className="block text-xl font-extrabold">{PLAN_LABELS[plan]}</span>
                <PlanPrice plan={plan} layout="stacked" className="mt-1.5" />
                {plan === 'pedagang' && <span className="mt-2 inline-block rounded-full bg-card px-3 py-0.5 text-xs font-bold text-primary-strong">Uji coba {TRIAL_DAYS} hari</span>}
              </th>
            ))}
          </tr>
        </thead>
        {PLAN_COMPARISON.map((group) => (
          <tbody key={group.title}>
            <tr className="border-y bg-surface"><th colSpan={4} scope="colgroup" className="px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{group.title}</th></tr>
            {group.rows.map((row) => (
              <tr key={row.label} className="border-b transition-colors last:border-b-0 hover:bg-surface/50">
                <th scope="row" className="p-4 pl-5 align-top font-semibold">
                  {row.label}
                  {row.hint && <span className="mt-1 block text-sm font-normal text-muted-foreground">{row.hint}</span>}
                </th>
                {PLANS.map((plan) => (
                  <td key={plan} className={`p-4 text-center align-middle ${plan === 'pedagang' ? 'bg-primary-soft/40' : ''}`}><Cell value={row.cells[plan]} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot>
          <tr className="border-t">
            <td className="p-5" />
            {PLANS.map((plan) => (
              <td key={plan} className="p-5">
                <Button asChild variant={plan === 'pedagang' ? 'default' : 'outline'} className="w-full">
                  <Link href="/daftar">{plan === 'pemula' ? 'Mulai Gratis' : 'Daftar Sekarang'}</Link>
                </Button>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
