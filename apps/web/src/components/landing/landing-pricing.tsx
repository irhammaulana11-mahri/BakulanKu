import { PLAN_LABELS, TRIAL_DAYS } from '@bakulanku/shared';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { InDevelopment } from '@/components/info/in-development';
import { PlanComparison } from '@/components/landing/plan-comparison';
import { PlanPrice } from '@/components/plan-price';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { IN_DEVELOPMENT, PLAN_OFFERS } from '@/content/plans';
import { SectionBand } from './section-band';

/** Plan cards on a phone, the comparison table on wider screens, and what is still in development. */
export function LandingPricing() {
  return (
    <SectionBand
      id="harga"
      title="Harga"
      subtitle={`Mulai gratis dengan paket ${PLAN_LABELS.pemula}, atau coba fitur ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari.`}
    >
      {/* Phone: one card per plan. Tablet and wider: the plans side by side in one table (PlanComparison). */}
      <div className="grid gap-4 md:hidden">
        {PLAN_OFFERS.map(({ plan, points }) => {
          const featured = plan === 'pedagang';
          return (
            <Card
              key={plan}
              className={`flex h-full flex-col justify-between rounded-3xl p-6 ${
                featured ? 'border-2 border-primary shadow-sm' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-xl font-extrabold">{PLAN_LABELS[plan]}</CardTitle>
                  {featured && (
                    <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-strong">
                      Uji coba {TRIAL_DAYS} hari
                    </span>
                  )}
                </div>
                <PlanPrice plan={plan} className="mt-3" />
                <ul className="mt-5 space-y-2.5">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button asChild variant={featured ? 'default' : 'outline'} className="mt-6 w-full">
                <Link href="/daftar">{plan === 'pemula' ? 'Mulai Gratis' : 'Daftar Sekarang'}</Link>
              </Button>
            </Card>
          );
        })}
      </div>
      <PlanComparison />
      {/* Features that are not available yet stay in their own block (rule 16). */}
      <div className="mt-6 lg:mt-8">
        <InDevelopment items={IN_DEVELOPMENT} />
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Harga masih bisa berubah sebelum peluncuran. Bayar langganan: transfer manual, dikonfirmasi admin.
      </p>
    </SectionBand>
  );
}
