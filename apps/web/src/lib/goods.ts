import type { GOODS_CATEGORIES } from '@bakulanku/shared';

export const GOODS_LABELS: Record<(typeof GOODS_CATEGORIES)[number], string> = {
  sayur_buah: 'Sayur dan buah',
  daging_ikan: 'Daging dan ikan',
  sembako: 'Sembako',
  bumbu_rempah: 'Bumbu dan rempah',
  makanan_minuman: 'Makanan dan minuman jadi',
  jajanan_kue: 'Jajanan dan kue',
  kelontong: 'Warung kelontong',
  pakaian_kain: 'Pakaian dan kain',
  elektronik_aksesori: 'Elektronik dan aksesori',
  perabot_rumah: 'Perabot dan peralatan rumah',
  tanaman_bunga: 'Tanaman dan bunga',
  jasa_laundry: 'Jasa laundry',
  lainnya: 'Lainnya',
};
