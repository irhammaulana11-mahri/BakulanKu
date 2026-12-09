import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { AdminScreen } from '../../admin-screen';

export const metadata: Metadata = { title: 'Detail pengguna', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ userId: string }> }) {
  const parsed = z.uuid().safeParse((await params).userId);
  if (!parsed.success) notFound();
  return <AdminScreen section="users" detailId={parsed.data} />;
}
