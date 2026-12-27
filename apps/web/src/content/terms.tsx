import type { InfoPageContent } from '@/lib/info';
import { termsPaymentSections } from './terms-sections-payment';
import { termsRulesSections } from './terms-sections-rules';
import { termsServiceSections } from './terms-sections-service';

export const termsPage: InfoPageContent = {
  path: '/syarat-layanan',
  title: 'Syarat Layanan',
  description: 'Aturan memakai BakulanKu untuk pedagang dan pembeli.',
  updatedAt: '2026-12-15',
  numbered: true,
  intro: (
    <p>
      Syarat ini berlaku untuk semua yang memakai BakulanKu: pedagang dan pembeli (juga karyawan toko). Dengan memakai
      BakulanKu, Anda setuju dengan syarat ini dan dengan Kebijakan Privasi.
    </p>
  ),
  sections: [...termsServiceSections, ...termsPaymentSections, ...termsRulesSections],
};
