import type { Metadata } from 'next';
import { FirstSteps } from '@/components/merchant/settings/first-steps';

export const metadata: Metadata = { title: 'Panduan mulai' };

export default function Page() {
  return <FirstSteps />;
}
