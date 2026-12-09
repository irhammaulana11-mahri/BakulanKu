import type { Metadata } from 'next';
import { AdminScreen } from '../admin-screen';

export const metadata: Metadata = { title: 'Toko', robots: { index: false, follow: false } };

export default function Page() {
  return <AdminScreen section="stores" />;
}
