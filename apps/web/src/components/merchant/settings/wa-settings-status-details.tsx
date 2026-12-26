'use client';

import { WA_STATUS_EXPLANATION, type WaSettings } from '@/lib/store/wa-settings';
import { dateTime, providerName, hostOf } from './wa-settings-shared';

export function WaStatusDetails({ data }: { data: WaSettings }) {
  const status = data.status;
  return (
    <>
  {data.configured && status ? (
    <>
      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
          <dt className="text-muted-foreground">Layanan</dt>
          <dd className="font-bold">{providerName(data.provider)}</dd>
        </div>
        {data.sessionId && (
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">{data.provider === 'watzap' ? 'Number Key' : 'ID sesi'}</dt>
            <dd className="break-all text-right font-semibold tabular-nums">{data.sessionId}</dd>
          </div>
        )}
        {data.baseUrl && (
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">Alamat server</dt>
            <dd className="break-all text-right font-semibold">{hostOf(data.baseUrl)}</dd>
          </div>
        )}
        {data.timeoutMs !== null && (
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">Batas waktu</dt>
            <dd className="font-semibold tabular-nums">{Math.round(data.timeoutMs / 1000)} detik</dd>
          </div>
        )}
        {data.testedAt && (
          <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
            <dt className="text-muted-foreground">Terakhir diuji</dt>
            <dd className="text-right font-semibold tabular-nums">{dateTime.format(new Date(data.testedAt))}</dd>
          </div>
        )}
      </dl>
      <p className="rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
        {WA_STATUS_EXPLANATION[status]}
      </p>
    </>
  ) : (
    <p className="rounded-xl bg-surface p-4 text-sm leading-relaxed text-muted-foreground">
      Pesan ke pembeli saat ini dikirim lewat WhatsApp BakulanKu. Anda dapat memasang sesi WhatsApp lapak sendiri melalui layanan <strong>Wazap</strong>, <strong>StarSender</strong>, <strong>Fonnte</strong>, atau <strong>WatZap</strong>.
    </p>
  )}
    </>
  );
}
