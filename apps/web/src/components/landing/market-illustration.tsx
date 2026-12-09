import { Bell, CheckCircle2, Store, Wallet } from 'lucide-react';

/**
 * Lightweight inline SVG + HTML illustration for the landing hero.
 * Uses only semantic theme tokens from globals.css (no external images, no hex)
 * so LCP stays fast on weak mobile connections.
 */
export function MarketIllustration() {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      {/* Soft organic backdrop */}
      <div className="relative overflow-hidden rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <svg
          viewBox="0 0 420 260"
          role="img"
          aria-label="Ilustrasi lapak pasar BakulanKu dengan pedagang dan pembeli"
          className="h-auto w-full"
        >
          {/* Warm background blobs */}
          <circle cx="95" cy="120" r="82" className="fill-primary-soft" />
          <circle cx="315" cy="135" r="90" className="fill-success-soft" />
          <rect x="28" y="216" width="364" height="12" rx="6" className="fill-chip" />

          {/* Market stall awning */}
          <rect x="82" y="88" width="196" height="128" rx="12" className="fill-surface stroke-border" strokeWidth="2" />
          <path d="M72 88 L288 88 L274 52 L86 52 Z" className="fill-primary" />
          {/* Awning stripes */}
          <path d="M118 52 L112 88 L142 88 L146 52 Z" className="fill-primary-foreground/25" />
          <path d="M178 52 L176 88 L206 88 L206 52 Z" className="fill-primary-foreground/25" />
          <path d="M238 52 L240 88 L270 88 L264 52 Z" className="fill-primary-foreground/25" />

          {/* Stall counter & produce baskets */}
          <rect x="98" y="152" width="164" height="64" rx="8" className="fill-chip stroke-border" strokeWidth="2" />
          <ellipse cx="136" cy="146" rx="22" ry="10" className="fill-success" />
          <ellipse cx="182" cy="146" rx="22" ry="10" className="fill-primary" />
          <ellipse cx="226" cy="146" rx="20" ry="9" className="fill-success-strong" />

          {/* Cheerful merchant character */}
          <circle cx="180" cy="116" r="14" className="fill-foreground" />
          <path d="M158 152 C158 134, 202 134, 202 152 Z" className="fill-primary-strong" />

          {/* Cheerful buyer with phone */}
          <circle cx="332" cy="118" r="15" className="fill-foreground" />
          <path d="M306 184 C306 144, 358 144, 358 184 L354 216 L310 216 Z" className="fill-success-strong" />
          {/* Buyer phone */}
          <rect x="286" y="146" width="22" height="36" rx="4" className="fill-card stroke-foreground" strokeWidth="2" />
          <rect x="290" y="152" width="14" height="20" rx="2" className="fill-primary-soft" />
        </svg>

        {/* Floating status cards inspired by Tokopedia's clean UI callouts */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border bg-surface p-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-strong">
              <Bell aria-hidden className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">Pesanan Bu Sari</p>
              <p className="truncate text-xs text-muted-foreground">2 kg cabai · Konfirmasi harga</p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border bg-surface p-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong">
              <CheckCircle2 aria-hidden className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">Siap diambil · 482</p>
              <p className="truncate text-xs text-muted-foreground">Pembeli diberi tahu lewat WhatsApp</p>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Store aria-hidden className="size-4 text-primary-strong" />
            Link toko langsung dari browser
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-success-strong">
            <Wallet aria-hidden className="size-4" />
            Bayar saat ambil
          </span>
        </div>
      </div>
    </div>
  );
}
