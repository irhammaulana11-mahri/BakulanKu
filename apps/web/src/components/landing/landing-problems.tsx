import { Card } from '@/components/ui/card';
import { PROBLEMS } from './landing-content';
import { SectionBand } from './section-band';

/** What goes wrong at a stall today, and what BakulanKu does about it. */
export function LandingProblems() {
  return (
    <SectionBand
      title="Masalah di lapak, dan jalan keluarnya"
      subtitle="Dibuat khusus untuk alur jualan lapak yang serba cepat dan harganya dinamis."
      surface="card"
    >
      <ul className="grid gap-5 md:grid-cols-3 lg:gap-6">
        {PROBLEMS.map(([problem, solution]) => (
          <li key={problem}>
            <Card className="flex h-full flex-col justify-between gap-5 rounded-3xl bg-surface p-6">
              <div>
                <span className="inline-block rounded-full bg-chip px-3 py-1 text-xs font-bold text-foreground">
                  Masalah
                </span>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{problem}</p>
              </div>
              <div className="border-t pt-4">
                <span className="inline-block rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success-strong">
                  Dengan BakulanKu
                </span>
                <p className="mt-3 text-base font-semibold leading-relaxed text-foreground">{solution}</p>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </SectionBand>
  );
}
