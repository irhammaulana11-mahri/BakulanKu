import { Card } from '@/components/ui/card';
import { SIGNUP_STEPS } from '@/content/signup-steps';
import { SectionBand } from './section-band';

/** The three steps to start. */
export function LandingSteps() {
  return (
    <SectionBand
      id="cara-kerja"
      title="3 langkah mulai"
      subtitle="Tidak perlu alat tambahan. Cukup HP dengan WhatsApp yang sudah Anda pakai sehari-hari."
    >
      <ol className="grid gap-5 md:grid-cols-3 lg:gap-6">
        {SIGNUP_STEPS.map(([title, text], index) => (
          <li key={title}>
            <Card className="flex h-full gap-4 rounded-3xl p-6 md:flex-col">
              <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-xl font-extrabold text-primary-foreground">
                {index + 1}
              </span>
              <div>
                <h3 className="text-lg font-extrabold">{title}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{text}</p>
              </div>
            </Card>
          </li>
        ))}
      </ol>
    </SectionBand>
  );
}
