import type { Metadata } from 'next';
import { MyAttendance } from '@/components/merchant/team/my-attendance';

export const metadata: Metadata = { title: 'Absen' };

export default function Page() {
  return <MyAttendance />;
}
