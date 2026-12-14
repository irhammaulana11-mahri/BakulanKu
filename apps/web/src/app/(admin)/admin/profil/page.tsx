import type { Metadata } from 'next';
import { AdminScreen } from '../admin-screen';

export const metadata: Metadata = { title: 'Profil Saya' };

export default function AdminProfilePage() {
  return <AdminScreen section="profile" />;
}
