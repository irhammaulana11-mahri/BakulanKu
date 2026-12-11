import { phoneSchema } from '@bakulanku/shared';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FACTS, INFO_PAGES_DRAFT, type Fact, type FactKind, type FactName } from '@/content/facts';

export interface InfoSection {
  /** Anchor in the URL, e.g. #hak-anda. Keep it stable: people share these links. */
  id: string;
  title: string;
  body: ReactNode;
}

export interface InfoPageContent {
  path: '/kebijakan-privasi' | '/syarat-layanan' | '/bantuan' | '/aplikasi';
  title: string;
  description: string;
  /** YYYY-MM-DD, shown as "Terakhir diperbarui". Change it whenever the text changes. */
  updatedAt: string;
  intro: ReactNode;
  sections: InfoSection[];
  /** Legal pages number their sections so people can refer to them. */
  numbered?: boolean;
  /** The "Draf" notice is about legal text. A page without legal text sets this to false. Default: true. */
  legalDraft?: boolean;
}

/** Footer order. */
export const INFO_LINKS = [
  { href: '/bantuan', label: 'Bantuan' },
  { href: '/aplikasi', label: 'Pasang aplikasi' },
  { href: '/syarat-layanan', label: 'Syarat layanan' },
  { href: '/kebijakan-privasi', label: 'Kebijakan privasi' },
] as const;

const PREFIX: Record<FactKind, string> = {
  decide: 'belum ditentukan',
  confirm: 'belum dipastikan',
  review: 'perlu ditinjau ahli hukum',
};

export const placeholderText = (fact: Fact) => `«[${PREFIX[fact.kind ?? 'decide']}: ${fact.label}]»`;

export const factText = (fact: Fact) => fact.value ?? placeholderText(fact);

export function pendingFacts() {
  return (Object.entries(FACTS) as [FactName, Fact][])
    .filter(([, fact]) => fact.value === null)
    .map(([name, fact]) => ({ name, label: fact.label, placeholder: placeholderText(fact) }));
}

/** wa.me link, optionally starting with a message; null without a valid Indonesian mobile number. */
export function whatsAppUrl(number: string | null, text?: string): string | null {
  if (!number) return null;
  const parsed = phoneSchema.safeParse(number);
  if (!parsed.success) return null;
  return `https://wa.me/${parsed.data.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** '2026-12-07' → '7 Desember 2026'. A calendar date, so no time zone shifts it. */
export function formatUpdatedDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
    throw new RangeError(`Not a calendar date: ${isoDate}`);
  }
  return dateFormat.format(date);
}

export function infoMetadata(
  page: { title: string; description: string; legalDraft?: boolean },
  draft: boolean = INFO_PAGES_DRAFT && page.legalDraft !== false,
): Metadata {
  const metadata = { title: page.title, description: page.description };
  return draft ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}
