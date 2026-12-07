import type { GOODS_CATEGORIES } from '@bakulanku/shared';

export const GOODS_LABELS: Record<(typeof GOODS_CATEGORIES)[number], string> = {
  sayur_buah: 'Sayur dan buah',
  daging_ikan: 'Daging dan ikan',
  sembako: 'Sembako',
  bumbu_rempah: 'Bumbu dan rempah',
  lainnya: 'Lainnya',
};
