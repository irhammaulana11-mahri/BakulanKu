'use client';

/**
 * T31: the support WhatsApp number the admin sets. It is read in the browser so the pages around it stay static;
 * until it arrives, or when it cannot be read, they show what they showed without a number.
 */
import { MessageCircle } from 'lucide-react';
import { Fact, P } from '@/components/info/prose';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { whatsAppUrl } from '@/lib/info';
import { useLoad } from '@/lib/use-load';

const SIGN_UP_MESSAGE = 'Halo, saya mau mendaftarkan lapak di BakulanKu.';

function useSupportPhone(): string | null {
  const { data } = useLoad(() => api.request('getSupportContact'), 'support-contact');
  return data?.phone ?? null;
}

function ChatLink({ url, children, ...props }: { url: string; children: string } & React.ComponentProps<typeof Button>) {
  return (
    <Button asChild {...props}>
      <a href={url} target="_blank" rel="noopener noreferrer">
        <MessageCircle aria-hidden />
        {children}
      </a>
    </Button>
  );
}

/** Nothing at all without a number: the sign-up form is the main way in. */
export function SignUpByWhatsApp({ className }: { className?: string }) {
  const url = whatsAppUrl(useSupportPhone(), SIGN_UP_MESSAGE);
  return url && <ChatLink url={url} variant="outline" className={className}>Daftar lewat WhatsApp</ChatLink>;
}

export function SupportChatButton() {
  const url = whatsAppUrl(useSupportPhone());
  return url
    ? <ChatLink url={url} size="lg" className="mt-4 w-full">Chat bantuan di WhatsApp</ChatLink>
    : <P>WhatsApp bantuan: <Fact name="supportWhatsApp" /></P>;
}

export function SupportPhone() {
  return useSupportPhone() ?? <Fact name="supportWhatsApp" />;
}
