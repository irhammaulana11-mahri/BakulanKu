import { ArrowLeft, Hash } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { PublicHeader } from '@/components/public-header';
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
      <PublicHeader offer="both" />

      {/* Phone and tablet: one column, contents first. From a laptop up: contents stay beside the text while reading. */}
      <main className="mx-auto max-w-7xl px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-12 lg:pb-20">
        <div className="lg:grid lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-9 lg:col-start-4 lg:row-start-1">
            {INFO_PAGES_DRAFT && (
              <div role="note" className="mb-6 rounded-2xl border-2 border-dashed border-primary-strong bg-card p-4">
                <p className="font-extrabold text-primary-strong">Draf — menunggu persetujuan</p>
                <p className="mt-1 text-sm leading-6">
                  Teks ini belum final dan belum ditinjau ahli hukum. Bagian bertanda «[…]» masih harus diisi atau dipastikan.
                </p>
              </div>
            )}

            <p className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-bold text-primary-strong">
              <Image src="/images/bakulanku-icon.png" alt="" width={16} height={16} className="shrink-0 rounded-xs" />
              Pusat Informasi BakulanKu
            </p>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight lg:text-4xl">{page.title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Terakhir diperbarui <time dateTime={page.updatedAt}>{formatUpdatedDate(page.updatedAt)}</time>
            </p>
            <div className="mt-4 text-lg leading-8 text-muted-foreground">{page.intro}</div>
          </div>

          <nav aria-labelledby="daftar-isi" className="mt-6 self-start rounded-2xl border bg-card px-4 py-3 shadow-xs lg:sticky lg:top-20 lg:col-span-3 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0">
            <h2 id="daftar-isi" className="text-base font-bold">Daftar isi</h2>
            <ol className="mt-1 md:columns-2 lg:columns-1">
              {page.sections.map((section, i) => (
                <li key={section.id} className="break-inside-avoid">
                  <a href={`#${section.id}`} className="flex min-h-12 items-center py-1 font-semibold leading-snug text-primary-strong underline-offset-4 transition-colors hover:underline">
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
                    <Hash aria-hidden className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary-strong" />
                  </a>
                </h2>
                {section.body}
              </section>
            ))}

            <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
              <div>
                <p className="font-bold">Siap mulai berjualan dengan BakulanKu?</p>
                <p className="text-sm text-muted-foreground">Pendaftaran lapak hanya butuh 2 menit, gratis selamanya untuk paket Pemula.</p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button asChild variant="outline">
                  <Link href="/">
                    <ArrowLeft aria-hidden className="size-4" />
                    Beranda
                  </Link>
                </Button>
                <Button asChild>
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
