import { slugSchema } from '@bakulanku/shared';
import { notFound } from 'next/navigation';
import { Placeholder } from '@/components/placeholder';

export default async function PublicStorePage({ params }: { params: Promise<{ slugToko: string }> }) {
  const slug = slugSchema.safeParse((await params).slugToko);
  if (!slug.success) notFound();
  return <Placeholder title="Toko" note="Daftar barang toko ini sedang disiapkan." />;
}
