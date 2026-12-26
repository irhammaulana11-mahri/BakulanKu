import { WA_PROVIDER_IDS, waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { Cloud, FlaskConical, MessageCircle, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { type ResponseOf } from '@/lib/api';

export type List = ResponseOf<'getWaGateways'>;
export type Gateway = List['gateways'][number];

/** The gateways that are set up with an address and a key; their texts come from the shared definition. */
export const isKeyed = (id: Gateway['id']): id is WaProviderId => (WA_PROVIDER_IDS as readonly string[]).includes(id);

const FIXED_ABOUT = {
  cloud_api: { name: 'WhatsApp Cloud API (resmi)', text: 'Jalur resmi dari Meta. Belum dibangun, jadi belum bisa dipilih.' },
  outbox: { name: 'Berkas uji (outbox)', text: 'Pesan hanya ditulis ke berkas di server dan tidak terkirim ke siapa pun. Untuk pengembangan, bukan untuk server produksi.' },
} as const;

export const aboutOf = (id: Gateway['id']): { name: string; text: string } => {
  if (!isKeyed(id)) return FIXED_ABOUT[id];
  const definition = waProviderDefinition(id);
  return { name: definition.label, text: definition.description };
};

export function gatewayIcon(id: Gateway['id']) {
  if (id === 'cloud_api') return Cloud;
  if (id === 'outbox') return FlaskConical;
  if (id === 'starsender') return Send;
  return MessageCircle;
}

export function statusBadge(gateway: Gateway) {
  if (!gateway.available) return <Badge tone="outline">{gateway.devOnly ? 'Mode dev' : 'Segera hadir'}</Badge>;
  if (gateway.active) return <Badge tone="success">Dipakai</Badge>;
  if (!gateway.configured) return <Badge tone="neutral">Belum diisi</Badge>;
  if (gateway.status === 'terhubung') return <Badge tone="success">Lolos uji</Badge>;
  if (gateway.status === 'gagal') return <Badge tone="warning">Gagal diuji</Badge>;
  return <Badge tone="warning">Belum diuji</Badge>;
}
