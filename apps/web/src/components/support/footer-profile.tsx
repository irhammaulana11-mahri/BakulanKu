'use client';

/**
 * The parts of the footer that the admin writes (app name, description, PIC e-mail, support WhatsApp, set in /admin/pengaturan).
 * They are read in the browser so the pages around them stay static. Until they arrive, or when they cannot be read,
 * the footer shows its own words and leaves out what it has no value for; it never shows a draft placeholder.
 */
import { HelpCircle, Mail, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { whatsAppUrl } from '@/lib/info';
import { useLoad } from '@/lib/use-load';

export const DEFAULT_APP_NAME = 'BakulanKu';
export const DEFAULT_DESCRIPTION = 'Digitalisasi lapak dan toko kecil: terima pesanan lewat link toko, dan catat uang masuk dan keluar dengan rapi.';

export function useFooterProfile() {
  const { data } = useLoad(() => api.request('getSupportContact'), 'support-contact');
  return {
    appName: data?.appName ?? DEFAULT_APP_NAME,
    description: data?.description ?? DEFAULT_DESCRIPTION,
    phone: data?.phone ?? null,
    email: data?.email ?? null,
  };
}

export function FooterAppName() {
  return <>{useFooterProfile().appName}</>;
}

export function FooterDescription() {
  return <>{useFooterProfile().description}</>;
}

export function FooterCopyright() {
  return <>© {new Date().getFullYear()} {useFooterProfile().appName}. Seluruh hak dilindungi.</>;
}

export function FooterContact() {
  const { phone, email, appName } = useFooterProfile();
  const url = whatsAppUrl(phone, `Halo, saya mau bertanya tentang ${appName}.`);
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-background/75">Ada pertanyaan? Hubungi kami, atau lihat halaman bantuan.</p>
      {url && (
        <Button asChild size="lg" className="w-full sm:w-auto">
          <a href={url} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden />
            Chat WhatsApp
          </a>
        </Button>
      )}
      <div className="space-y-0.5 pt-1">
        {email && (
          <a href={`mailto:${email}`} className="flex min-h-12 items-center gap-2 break-all text-sm text-background/85 underline-offset-4 transition-colors hover:text-background hover:underline">
            <Mail aria-hidden className="size-4 shrink-0" />
            {email}
          </a>
        )}
        <Link
          href="/bantuan"
          className="flex min-h-12 items-center gap-2 text-sm font-semibold text-background/85 underline-offset-4 transition-colors hover:text-background hover:underline"
        >
          <HelpCircle aria-hidden className="size-4 shrink-0" />
          Buka halaman bantuan
        </Link>
      </div>
    </div>
  );
}
