import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';

/**
 * Stripe/Vercel-style settings row:
 * - Left (4 cols on desktop): section title, concise context, and optional status/link.
 * - Right (8 cols on desktop): clean raised Card for form controls.
 */
export function ProfileSection({
  title,
  description,
  meta,
  children,
}: {
  title: string;
  description: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-8">
      <div className="space-y-1.5 lg:col-span-4 lg:pt-1">
        <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">{title}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">{description}</p>
        {meta && <div className="pt-1">{meta}</div>}
      </div>
      <div className="lg:col-span-8">
        <Card className="rounded-2xl p-5 shadow-card sm:p-6">{children}</Card>
      </div>
    </section>
  );
}
