import Image from 'next/image';
import Link from 'next/link';
import { FooterAppName, FooterContact, FooterCopyright, FooterDescription } from '@/components/support/footer-profile';
import { INFO_LINKS } from '@/lib/info';

/** On the landing page these are anchors; elsewhere they lead back to it. */
const QUICK_LINKS = [
  { href: '/', label: 'Beranda' },
  { href: '/#cara-kerja', label: 'Cara kerja' },
  { href: '/#fitur', label: 'Fitur' },
  { href: '/#harga', label: 'Harga' },
  { href: '/#tanya-jawab', label: 'Tanya jawab' },
  { href: '/daftar', label: 'Daftar' },
  { href: '/masuk', label: 'Masuk' },
] as const;

const linkClass =
  'flex min-h-12 items-center text-background/80 underline-offset-4 transition-colors hover:text-background hover:underline focus-visible:text-background aria-[current=page]:font-bold aria-[current=page]:text-background';

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      {children}
    </div>
  );
}

/**
 * The footer of every public page: what BakulanKu is, where to go, the legal pages, and a way to ask by WhatsApp.
 * Dark on purpose, so the page has a clear end. `current` marks the info page the reader is on.
 */
export function SiteFooter({ current }: { current?: string }) {
  return (
    <footer className="bg-foreground text-background">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1.3fr] lg:gap-10 xl:gap-12">
          <div>
            <Link href="/" className="inline-flex min-h-12 items-center gap-2.5 text-2xl font-extrabold tracking-tight">
              <Image
                src="/images/bakulanku-icon.png"
                alt=""
                width={34}
                height={34}
                className="shrink-0 rounded-lg"
              />
              <FooterAppName />
            </Link>
            <p className="mt-3 max-w-xs leading-relaxed text-background/80">
              <FooterDescription />
            </p>
          </div>

          <Column title="Menu cepat">
            <nav aria-label="Menu cepat">
              <ul>
                {QUICK_LINKS.map(({ href, label }) => (
                  <li key={href}><Link href={href} className={linkClass}>{label}</Link></li>
                ))}
              </ul>
            </nav>
          </Column>

          <Column title="Informasi">
            <nav aria-label="Informasi">
              <ul>
                {INFO_LINKS.map(({ href, label }) => (
                  <li key={href}>
                    <Link href={href} aria-current={current === href ? 'page' : undefined} className={linkClass}>{label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          </Column>

          <Column title="Kontak kami">
            <FooterContact />
          </Column>
        </div>
      </div>

      <div className="border-t border-background/15">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-center text-sm text-background/80 sm:px-6 md:flex-row md:text-left lg:px-10">
          <p><FooterCopyright /></p>
          <p>Dibuat untuk pedagang pasar di Indonesia.</p>
        </div>
      </div>
    </footer>
  );
}
