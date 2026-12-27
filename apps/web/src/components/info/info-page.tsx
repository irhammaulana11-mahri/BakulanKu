import { ArrowLeft, Hash } from 'lucide-react';
import Link from 'next/link';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { Button } from '@/components/ui/button';
import { INFO_PAGES_DRAFT } from '@/content/facts';
import { formatUpdatedDate, type InfoPageContent } from '@/lib/info';

const heading = (page: InfoPageContent, index: number) =>
  page.numbered ? `${index + 1}. ${page.sections[index]!.title}` : page.sections[index]!.title;

/** Shared layout for the privacy policy, terms and help: draft notice, date, contents, sections, footer. */
export function InfoPage({ page }: { page: InfoPageContent }) {
  return (
    <>
      <LandingHeader activePath={page.path} />

      {/* Phone and tablet: one column, contents first. From a laptop up: contents stay beside the text while reading. */}
      <main className="mx-auto max-w-[90rem] px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-12 lg:pb-20">
        <div className="lg:grid lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-9 lg:col-start-4 lg:row-start-1">
            {INFO_PAGES_DRAFT && page.legalDraft !== false && (
              <div role="note" className="mb-6 rounded-2xl border-2 border-dashed border-primary-strong bg-card p-4">
                <p className="font-extrabold text-primary-strong">Draf — menunggu persetujuan</p>
                <p className="mt-1 text-sm leading-6">
                  Teks ini belum final dan belum ditinjau ahli hukum. Bagian bertanda «[…]» masih harus diisi atau dipastikan.
                </p>
              </div>
            )}

            <h1 className="text-3xl font-extrabold leading-tight tracking-tight lg:text-4xl">{page.title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Terakhir diperbarui <time dateTime={page.updatedAt}>{formatUpdatedDate(page.updatedAt)}</time>
            </p>
            <div className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg sm:leading-8">{page.intro}</div>
          </div>

          <nav aria-labelledby="daftar-isi" className="mt-6 self-start rounded-2xl border bg-card p-4 shadow-card lg:sticky lg:top-20 lg:col-span-3 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0">
            <h2 id="daftar-isi" className="px-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Daftar isi</h2>
            <ol className="mt-2 space-y-0.5 md:columns-2 lg:columns-1">
              {page.sections.map((section, i) => (
                <li key={section.id} className="break-inside-avoid">
                  <a
                    href={`#${section.id}`}
                    className="flex min-h-12 items-center rounded-lg px-2.5 py-1.5 text-sm font-medium leading-snug text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {heading(page, i)}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="lg:col-span-9 lg:col-start-4 lg:row-start-2">
            {page.sections.map((section, i) => (
              <section key={section.id} aria-labelledby={section.id} className="mt-10 first:lg:mt-6">
                {/* The heading links to itself, so a section can be shared with a long press. */}
                <h2 id={section.id} className="scroll-mt-20 text-2xl font-extrabold leading-tight">
                  <a href={`#${section.id}`} className="group flex min-h-12 items-center gap-2">
                    <span>{heading(page, i)}</span>
                    <Hash aria-hidden className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:text-primary-strong group-hover:opacity-100 group-focus-visible:opacity-100" />
                  </a>
                </h2>
                {section.body}
              </section>
            ))}

            <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card sm:flex-row sm:items-center sm:p-6">
              <div>
                <p className="font-bold text-foreground">Siap mulai berjualan dengan BakulanKu?</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Pendaftaran lapak hanya butuh 2 menit, gratis selamanya untuk paket Pemula.</p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row">
                <Button asChild variant="outline" className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto">
                  <Link href="/">
                    <ArrowLeft aria-hidden className="size-4" />
                    Beranda
                  </Link>
                </Button>
                <Button asChild className="w-full sm:w-auto">
                  <Link href="/daftar">Daftar Gratis</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <SiteFooter current={page.path} />
    </>
  );
}
