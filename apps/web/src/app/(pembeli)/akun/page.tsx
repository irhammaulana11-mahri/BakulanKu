import type { Metadata } from 'next';
import { AccountProfileScreen } from '@/components/profile/account-profile-screen';

export const metadata: Metadata = { title: 'Profil Akun' };

export default function Page() {
  return <AccountProfileScreen />;
}
