import type { Metadata } from 'next';
import { TeamScreen } from '@/components/merchant/team/team-screen';

export const metadata: Metadata = { title: 'Tim dan absensi' };

export default function Page() {
  return <TeamScreen />;
}
