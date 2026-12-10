'use client';

import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { whatsAppUrl } from '@/lib/info';
import { useLoad } from '@/lib/use-load';

/**
 * The contact column of the footer. The number is the support WhatsApp the admin sets; it arrives after the page is shown.
 * Without a number (not set, or cannot be read) the column points to the help page instead of showing a draft placeholder.
 */
export function FooterContact() {
  const { data } = useLoad(() => api.request('getSupportContact'), 'support-contact');
  const phone = data?.phone ?? null;
  const url = whatsAppUrl(phone, 'Halo, saya mau bertanya tentang BakulanKu.');
  return (
    <div className="space-y-4">
      <p className="leading-relaxed text-background/80">Ada pertanyaan? Chat kami lewat WhatsApp, atau lihat halaman bantuan.</p>
      {url && (
        <Button asChild size="lg" className="w-full sm:w-auto">
          <a href={url} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden />
            Chat WhatsApp
          </a>
        </Button>
      )}
      <Link
        href="/bantuan"
        className="flex min-h-12 items-center font-semibold text-background underline underline-offset-4 hover:no-underline"
      >
        Buka halaman bantuan
      </Link>
    </div>
  );
}
