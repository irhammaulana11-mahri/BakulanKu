import type { Metadata } from 'next';
import { MerchantProfileScreen } from '@/components/merchant/profile/merchant-profile-screen';

export const metadata: Metadata = { title: 'Profil Saya' };

export default function Page() {
  return <MerchantProfileScreen />;
}
