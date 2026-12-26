'use client';

import { PLAN_GRACE_DAYS, PLAN_LABELS, type Plan } from '@bakulanku/shared';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { type Billing, CYCLE_LABELS } from './billing-shared';

export function BillingPlanStatus({ data, activePlan, statusTone, statusLabel, validUntilText, graceUntilText, isInGrace, isLapsed }: {
  data: Billing;
  activePlan: Plan;
  statusTone: 'warning' | 'success';
  statusLabel: string;
  validUntilText: string;
  graceUntilText: string;
  isInGrace: boolean;
  isLapsed: boolean;
}) {
  return (
  <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
    <div className="flex items-center justify-between gap-2 border-b pb-3">
      <h3 className="text-base font-extrabold">Status &amp; Ketentuan Paket</h3>
      <Badge tone={statusTone}>{statusLabel}</Badge>
    </div>

    <dl className="divide-y text-sm">
      <div className="flex items-center justify-between gap-4 py-2 first:pt-0">
        <dt className="text-muted-foreground">Paket terdaftar</dt>
        <dd className="font-bold">{PLAN_LABELS[data.plan]}</dd>
      </div>
      <div className="flex items-center justify-between gap-4 py-2">
        <dt className="text-muted-foreground">Paket berlaku</dt>
        <dd className="font-bold text-foreground">{PLAN_LABELS[activePlan]}</dd>
      </div>
      {data.plan !== 'pemula' && (
        <div className="flex items-center justify-between gap-4 py-2">
          <dt className="text-muted-foreground">Siklus tagihan</dt>
          <dd className="font-semibold">{CYCLE_LABELS[data.cycle]}</dd>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 py-2 last:pb-0">
        <dt className="text-muted-foreground">Berlaku sampai</dt>
        <dd className="font-bold tabular-nums">{validUntilText}</dd>
      </div>
    </dl>

    <div
      role="note"
      className={
        isInGrace || isLapsed
          ? 'flex items-start gap-2.5 rounded-xl border border-primary/30 bg-primary-soft/60 p-3.5 text-xs leading-relaxed text-foreground'
          : 'flex items-start gap-2.5 rounded-xl border border-border/70 bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground'
      }
    >
      {isInGrace || isLapsed ? (
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
      ) : (
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
      )}
      <div className="space-y-1">
        {isLapsed ? (
          <p>
            Masa aktif dan masa tenggang {PLAN_GRACE_DAYS} hari telah lewat tanpa perpanjangan. Paket lapak Anda diturunkan otomatis ke <strong>Pemula</strong> (batas 100 transaksi per bulan, batas 100 produk, dan lapak tambahan masuk mode baca) hingga perpanjangan dilunasi.
          </p>
        ) : isInGrace ? (
          <p>
            Paket Anda melewati tanggal berlaku dan sedang berada di <strong>masa tenggang {PLAN_GRACE_DAYS} hari</strong> (sampai <strong>{graceUntilText}</strong>). Segera lakukan perpanjangan agar tidak diturunkan ke paket <strong>Pemula</strong>.
          </p>
        ) : (
          <p>
            Sesuai ketentuan, paket berbayar yang melewati tanggal berlaku mendapat <strong>masa tenggang {PLAN_GRACE_DAYS} hari</strong> sebelum otomatis diturunkan ke <strong>Pemula</strong> (batas 100 transaksi per bulan dan 100 produk; lapak tambahan Juragan menjadi mode baca).
          </p>
        )}
      </div>
    </div>

    <div className="flex items-start gap-2 rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
      <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
      <span>
        Perpanjangan atau perubahan paket diproses lewat tagihan transfer manual oleh admin platform. Setelah dana terverifikasi, admin menandai tagihan lunas dan masa aktif diperbarui.
      </span>
    </div>
  </div>
  );
}
