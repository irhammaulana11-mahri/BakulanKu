import type { Metadata } from 'next';
import { AdminScreen } from '../admin-screen';

export const metadata: Metadata = { title: 'Pengaturan WhatsApp', robots: { index: false, follow: false } };

export default function Page() {
  return <AdminScreen section="whatsapp" />;
}
