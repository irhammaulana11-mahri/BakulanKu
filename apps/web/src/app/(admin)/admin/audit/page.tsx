import type { Metadata } from 'next';
import { z } from 'zod';
import { AdminScreen } from '../admin-screen';

export const metadata: Metadata = { title: 'Catatan audit', robots: { index: false, follow: false } };

/** `?storeId=` narrows the log to one store; anything that is not an id is ignored. */
export default async function Page({ searchParams }: { searchParams: Promise<{ storeId?: string | string[] }> }) {
  const { storeId } = await searchParams;
  const parsed = z.uuid().safeParse(storeId);
  return <AdminScreen section="audit" storeId={parsed.success ? parsed.data : undefined} />;
}
