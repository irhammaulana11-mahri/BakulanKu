import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { AdminScreen } from '../../admin-screen';

export const metadata: Metadata = { title: 'Detail toko', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ storeId: string }> }) {
  const parsed = z.uuid().safeParse((await params).storeId);
  if (!parsed.success) notFound();
  return <AdminScreen section="stores" detailId={parsed.data} />;
}
