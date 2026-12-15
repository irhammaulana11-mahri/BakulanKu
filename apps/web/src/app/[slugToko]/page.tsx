import { slugSchema } from '@bakulanku/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StoreFront } from '@/components/buyer/store-front';

export const metadata: Metadata = {
  title: 'Toko',
};

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export default async function PublicStorePage({ params }: { params: Promise<{ slugToko: string }> }) {
  const slug = slugSchema.safeParse((await params).slugToko);
  if (!slug.success) notFound();

  let initialNotFound = false;
  let notFoundMessage: string | undefined;
  try {
    const res = await fetch(`${apiUrl}/v1/stores/${encodeURIComponent(slug.data)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (res.status === 404) {
      initialNotFound = true;
      const body = (await res.json().catch(() => undefined)) as { error?: { message?: string } } | undefined;
      notFoundMessage = body?.error?.message;
    }
  } catch {
    // Fall back to client-side loading when the internal API is unreachable (e.g., mocked browser tests).
  }

  return <StoreFront slug={slug.data} initialNotFound={initialNotFound} notFoundMessage={notFoundMessage} />;
}
