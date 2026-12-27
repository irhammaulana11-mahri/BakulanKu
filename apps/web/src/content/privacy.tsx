import type { InfoPageContent } from '@/lib/info';
import { privacyAboutSections } from './privacy-sections-about';
import { privacyAccessSections } from './privacy-sections-access';
import { privacyRightsSections } from './privacy-sections-rights';

export const privacyPage: InfoPageContent = {
  path: '/kebijakan-privasi',
  title: 'Kebijakan Privasi',
  description: 'Data apa yang dikumpulkan BakulanKu, untuk apa, di mana disimpan, dan apa hak Anda.',
  updatedAt: '2026-12-16',
  numbered: true,
  intro: (
    <p>
      Halaman ini menjelaskan data pribadi apa yang dikumpulkan BakulanKu, untuk apa, di mana disimpan, dan apa hak Anda.
      Kami menyusunnya mengikuti Undang-Undang Pelindungan Data Pribadi (UU No. 27 Tahun 2022, disebut UU PDP).
    </p>
  ),
  sections: [...privacyAboutSections, ...privacyAccessSections, ...privacyRightsSections],
};
