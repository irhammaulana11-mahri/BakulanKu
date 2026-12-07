import { Hash, Store } from 'lucide-react';
import Link from 'next/link';
import { SiteFooter } from '@/components/site-footer';
import { INFO_PAGES_DRAFT } from '@/content/facts';
import { formatUpdatedDate, type InfoPageContent } from '@/lib/info';

const heading = (page: InfoPageContent, index: number) =>
  page.numbered ? `${index + 1}. ${page.sections[index]!.title}` : page.sections[index]!.title;

/** Shared layout for the privacy policy, terms and help: draft notice, date, contents, sections, footer. */
export function InfoPage({ page }: { page: InfoPageContent }) {
  return (
    <>
      <header className="border-b bg-card">
        <div className="mx-auto max-w-prose px-4">
          <Link href="/" className="inline-flex min-h-12 items-center gap-2 text-lg font-extrabold text-primary-strong">
            <Store aria-hidden className="size-6" />
            BakulanKu
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-prose px-4 pt-6 pb-12">
        {INFO_PAGES_DRAFT && (
          <div role="note" className="mb-6 rounded-lg border-2 border-dashed border-primary-strong bg-card p-4">
            <p className="font-extrabold text-primary-strong">Draf — menunggu persetujuan</p>
            <p className="mt-1 text-sm leading-6">
              Teks ini belum final dan belum ditinjau ahli hukum. Bagian bertanda «[…]» masih harus diisi atau dipastikan.
            </p>
          </div>
        )}

        <h1 className="text-3xl font-extrabold leading-tight">{page.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Terakhir diperbarui <time dateTime={page.updatedAt}>{formatUpdatedDate(page.updatedAt)}</time>
        </p>
        <div className="mt-4 text-lg leading-8">{page.intro}</div>

        <nav aria-labelledby="daftar-isi" className="mt-6 rounded-lg border bg-card px-4 py-3">
          <h2 id="daftar-isi" className="text-base font-bold">Daftar isi</h2>
          <ol className="mt-1">
            {page.sections.map((section, i) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="flex min-h-12 items-center py-1 font-semibold leading-snug text-primary-strong underline underline-offset-4">
                  {heading(page, i)}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {page.sections.map((section, i) => (
          <section key={section.id} aria-labelledby={section.id} className="mt-10">
            {/* The heading links to itself, so a section can be shared with a long press. */}
            <h2 id={section.id} className="scroll-mt-4 text-2xl font-extrabold leading-tight">
              <a href={`#${section.id}`} className="group flex min-h-12 items-center gap-2">
                <span>{heading(page, i)}</span>
                <Hash aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </a>
            </h2>
            {section.body}
          </section>
        ))}
      </main>

      <SiteFooter current={page.path} />
    </>
  );
}
