import Link from 'next/link';
import { INFO_LINKS } from '@/lib/info';

/** Links to help, terms and privacy. `current` marks the page the reader is on. */
export function SiteFooter({ current }: { current?: string }) {
  return (
    <footer className="border-t bg-card">
      <nav aria-label="Informasi" className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-10">
        <ul className="flex flex-wrap gap-x-6">
          {INFO_LINKS.map(({ href, label }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={current === href ? 'page' : undefined}
                className="flex min-h-12 items-center font-semibold text-primary-strong underline underline-offset-4 aria-[current=page]:no-underline"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
