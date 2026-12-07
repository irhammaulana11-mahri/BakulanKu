export function Placeholder({ title, note = 'Halaman ini sedang disiapkan.' }: { title: string; note?: string }) {
  return (
    <main className="mx-auto max-w-md px-4 pt-8 pb-24">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-muted-foreground">{note}</p>
    </main>
  );
}
