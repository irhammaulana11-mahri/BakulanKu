import type { ReactNode } from 'react';

export function SectionBand({
  id,
  title,
  subtitle,
  surface = 'default',
  children,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  surface?: 'default' | 'card';
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={`scroll-mt-20 border-t py-14 md:py-20 lg:py-24 ${surface === 'card' ? 'bg-card' : 'bg-background'}`}
    >
      <div className="mx-auto max-w-[90rem] px-4 sm:px-6 lg:px-10">
        <div className="mb-10 max-w-2xl md:mx-auto md:text-center lg:mb-14 lg:max-w-3xl">
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl lg:text-4xl">{title}</h2>
          {subtitle && <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{subtitle}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}
