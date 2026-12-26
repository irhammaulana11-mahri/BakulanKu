import { FeatureShowcases } from '@/components/landing/feature-showcases';
import { Card } from '@/components/ui/card';
import { FEATURE_GROUPS } from './landing-content';
import { SectionBand } from './section-band';

/** The feature showcases and the feature groups. */
export function LandingFeatures() {
  return (
    <SectionBand
      id="fitur"
      title="Fitur"
      subtitle="Dari pesanan online sampai kasir, stok, dan catatan uang harian lapak Anda."
      surface="card"
    >
      <FeatureShowcases />

      <div className="space-y-8 border-t pt-12 lg:space-y-10 lg:pt-14">
        {FEATURE_GROUPS.map(({ title: groupTitle, items }, groupIndex) => (
          <div key={groupTitle}>
            <h3 className="mb-4 text-lg font-extrabold text-primary-strong lg:text-xl">{groupTitle}</h3>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {items.map(([Icon, title, text], index) => (
                <li key={title}>
                  <Card className="flex h-full gap-3.5 rounded-2xl bg-surface p-5 sm:flex-col">
                    <span
                      className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
                        (groupIndex + index) % 2 === 0
                          ? 'bg-primary-soft text-primary-strong'
                          : 'bg-success-soft text-success-strong'
                      }`}
                    >
                      <Icon aria-hidden className="size-6" />
                    </span>
                    <div>
                      <h4 className="text-base font-bold">{title}</h4>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </SectionBand>
  );
}
