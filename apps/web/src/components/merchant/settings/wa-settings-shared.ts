import { waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { inputClass } from '@/components/ui/form-controls';
import { cn } from '@/lib/utils';

export const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
export const POLL_MS = 2_000;
export const POLL_TRIES = 15;

export const providerName = (id: WaProviderId | null) => waProviderDefinition(id ?? 'wazap').label;
/** The host of an address the store typed, for the summary: the path and the rest are not needed to see where messages go. */
export const hostOf = (address: string) => { try { return new URL(address).host; } catch { return address; } };

export const subtleInput = cn(inputClass, 'rounded-xl px-3.5 text-sm');


export type Test = { kind: 'idle' } | { kind: 'running' } | { kind: 'done' } | { kind: 'slow' } | { kind: 'error'; message: string };
