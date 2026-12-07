import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { UiPreview } from './ui-preview';

export const metadata: Metadata = { title: 'Contoh komponen', robots: { index: false, follow: false } };
// Read UI_PREVIEW at request time, not at build time.
export const dynamic = 'force-dynamic';

/** Every base component in every state, for development and the Playwright checks. Hidden in production. */
export default function Page() {
  if (process.env.NODE_ENV === 'production' && process.env.UI_PREVIEW !== '1') notFound();
  return <UiPreview />;
}
