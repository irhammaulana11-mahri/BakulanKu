import { slugSchema } from '@bakulanku/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StoreFront } from '@/components/buyer/store-front';

export const metadata: Metadata = {
  title: 'Toko',
};

export default async function PublicStorePage({ params }: { params: Promise<{ slugToko: string }> }) {
  const slug = slugSchema.safeParse((await params).slugToko);
  if (!slug.success) notFound();
  return <StoreFront slug={slug.data} />;
}
