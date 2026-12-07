import type { Metadata } from 'next';
import { MoreScreen } from '@/components/merchant/settings/more-screen';

export const metadata: Metadata = { title: 'Lainnya' };

export default function Page() {
  return <MoreScreen />;
}
