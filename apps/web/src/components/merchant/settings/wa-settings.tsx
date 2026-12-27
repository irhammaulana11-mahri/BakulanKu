'use client';

import { canUse } from '@bakulanku/shared';
import { MessageSquare, Send, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { testFinished, WA_STATUS_LABEL, type WaSettings } from '@/lib/store/wa-settings';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { UpgradeHint } from '../upgrade-hint';
import { POLL_MS, POLL_TRIES, type Test } from './wa-settings-shared';
import { Editor } from './wa-settings-editor';
import { WaStatusDetails } from './wa-settings-status-details';
import { WaTestResult } from './wa-settings-test-result';

/** `canSet`: pasang or replace the session, which the plan gives; `canChange`: the permission, which also covers letting go of it. */
function Summary({ initial, canTest, canSet, canChange }: { initial: WaSettings; canTest: boolean; canSet: boolean; canChange: boolean }) {
  const { store } = useMerchantStore();
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [confirmingRelease, setConfirmingRelease] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [notice, setNotice] = useState('');
  const [test, setTest] = useState<Test>({ kind: 'idle' });
  const [actionError, setActionError] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const leftEditor = useRef(false);
  // One controller for every look at the result: leaving the screen, replacing or releasing the session stops the polling.
  const polling = useRef<AbortController | null>(null);
  useEffect(() => () => polling.current?.abort(), []);
  // Back from the form: put focus on the summary, so it does not fall to the top of the page.
  useEffect(() => { if (!editing && leftEditor.current) top.current?.focus(); }, [editing]);

  async function runTest() {
    const before = data;
    polling.current?.abort();
    const controller = new AbortController();
    polling.current = controller;
    const { signal } = controller;
    setNotice('');
    setActionError('');
    setTest({ kind: 'running' });
    try {
      await api.request('testWaSettings', { params: { storeId: store.storeId }, signal });
    } catch (failure) {
      if (signal.aborted) return;
      return setTest({ kind: 'error', message: errorMessage(failure) });
    }
    // The worker sends the message and records the result; the answer only says it was queued.
    for (let attempt = 0; attempt < POLL_TRIES; attempt += 1) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, POLL_MS);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      if (signal.aborted) return;
      try {
        const now = await api.request('getWaSettings', { params: { storeId: store.storeId }, signal });
        if (signal.aborted) return;
        setData(now);
        if (testFinished(before, now)) return setTest({ kind: 'done' });
      } catch {
        // A single missed look is fine; the next one tries again.
      }
    }
    if (!signal.aborted) setTest({ kind: 'slow' });
  }

  async function release() {
    polling.current?.abort();
    setReleasing(true);
    setActionError('');
    try {
      // If a code is needed, the api client asks for it and sends this same request again.
      const next = await api.request('releaseWaSettings', { params: { storeId: store.storeId } });
      setData(next);
      setNotice('Sesi WhatsApp lapak dilepas. Pesan ke pembeli kembali lewat WhatsApp BakulanKu.');
      setConfirmingRelease(false);
      setTest({ kind: 'idle' });
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
    setReleasing(false);
  }

  if (editing && canSet) {
    const close = () => { leftEditor.current = true; setEditing(false); };
    return (
      <Editor
        settings={data}
        onCancel={close}
        onSaved={(next) => {
          polling.current?.abort();
          setData(next);
          setTest({ kind: 'idle' });
          setNotice('Sesi disimpan. Uji kirim dulu supaya dipakai untuk pesan ke pembeli.');
          close();
        }}
      />
    );
  }

  const status = data.status;
  return (
    <div ref={top} tabIndex={-1} className="space-y-4 outline-none">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <MessageSquare aria-hidden className="size-4 text-primary-strong" />
            <h3 className="text-base font-extrabold">Status Sesi WhatsApp</h3>
          </div>
          {data.configured && status ? (
            <Badge tone={status === 'terhubung' ? 'success' : status === 'gagal' ? 'warning' : 'neutral'}>
              {WA_STATUS_LABEL[status]}
            </Badge>
          ) : (
            <Badge tone="neutral">Bawaan BakulanKu</Badge>
          )}
        </div>

        <WaStatusDetails data={data} />

        <WaTestResult test={test} data={data} />
        <FormError message={actionError} />

        <div className="flex flex-col gap-2.5 border-t pt-3 sm:flex-row sm:flex-wrap">
          {data.configured && canTest && (
            <Button type="button" loading={test.kind === 'running'} onClick={runTest} className="gap-1.5">
              <Send aria-hidden className="size-4" />
              Uji kirim ke nomor saya
            </Button>
          )}
          {canSet && (
            <Button
              type="button"
              variant={data.configured ? 'outline' : 'default'}
              disabled={test.kind === 'running'}
              onClick={() => {
                setNotice('');
                setEditing(true);
              }}
              className="gap-1.5"
            >
              <Settings2 aria-hidden className="size-4" />
              {data.configured ? 'Ganti sesi' : 'Pasang WhatsApp lapak'}
            </Button>
          )}
          {data.configured && canChange && (
            <Button
              type="button"
              variant="ghost"
              disabled={test.kind === 'running'}
              onClick={() => {
                setNotice('');
                setConfirmingRelease(true);
              }}
              className="gap-1.5 text-destructive hover:bg-primary-soft/40 sm:ml-auto"
            >
              <Trash2 aria-hidden className="size-4" />
              Lepas sesi
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmingRelease}
        title="Lepas sesi WhatsApp lapak?"
        description="Pesan ke pembeli akan kembali dikirim lewat WhatsApp BakulanKu. Aksi ini meminta kode verifikasi WhatsApp."
        confirmLabel="Ya, lepas sesi"
        cancelLabel="Batal"
        tone="destructive"
        loading={releasing}
        onCancel={() => {
          setConfirmingRelease(false);
          setTimeout(() => top.current?.focus(), 0);
        }}
        onConfirm={release}
      />
    </div>
  );
}

export function WaSettingsSection() {
  const { store } = useMerchantStore();
  const settings = useLoad((signal) => api.request('getWaSettings', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (settings.data) {
    // Juragan only. A store that left Juragan keeps what it set: it is told so, and can still let go of it.
    const planAllowed = canUse('multi_stall', storePlan(store));
    const hint = (
      <UpgradeHint feature="multi_stall" title="WhatsApp lapak sendiri">
        {settings.data.configured
          ? 'Sesi ini masih dipakai, tapi tidak bisa diganti atau diuji di paket Anda. Anda tetap bisa melepasnya.'
          : 'Pesan lapak ini dikirim lewat WhatsApp BakulanKu.'}
      </UpgradeHint>
    );
    if (!planAllowed && !settings.data.configured) return hint;
    return (
      <div className="space-y-4">
        {!planAllowed && hint}
        <Summary
          key={store.storeId}
          initial={settings.data}
          canTest={planAllowed && store.permissions.includes('toko.pengaturan')}
          canSet={planAllowed && store.permissions.includes('wa.ubah')}
          canChange={store.permissions.includes('wa.ubah')}
        />
      </div>
    );
  }
  if (settings.error) return <ErrorBlock error={settings.error} onRetry={settings.reload} retrying={settings.loading} />;
  return <StatusBlock kind="loading" title="Memuat WhatsApp lapak…" />;
}
