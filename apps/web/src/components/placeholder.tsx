import Link from 'next/link';

/** A page that is not built yet. It says so plainly and always offers a way back. */
export function Placeholder({ title, note = 'Halaman ini belum tersedia.', back = { href: '/', label: 'Kembali ke halaman awal' } }: {
  title: string;
  note?: string;
  back?: { href: string; label: string };
}) {
  return (
    <main className="mx-auto max-w-md px-4 pt-8 pb-24">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-muted-foreground">{note}</p>
      <Link
        href={back.href}
        className="mt-6 inline-flex min-h-12 items-center rounded-md border px-4 font-semibold text-accent-foreground underline-offset-4 hover:underline"
      >
        {back.label}
      </Link>
    </main>
  );
}
