import type { Metadata } from 'next';
import { AdminScreen } from '../admin-screen';

export const metadata: Metadata = { title: 'Ringkasan', robots: { index: false, follow: false } };

export default function Page() {
  return <AdminScreen section="summary" />;
}
