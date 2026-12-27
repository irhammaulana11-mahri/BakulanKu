import { useEffect, useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { api, errorMessage } from '@/lib/api';
import { isSettingsDirty, settingsToDraft, validateBackupSettings, type BackupSettings, type BackupSettingsDraft, type BackupSettingsFieldErrors } from './backup-format';
import { pickNextTime } from './backup-schedule-times';

/** Draft, validation and save/toggle actions of the backup schedule settings. */
export function useBackupSettingsForm({ settings, onSaved, onAccessLost }: {
  settings: BackupSettings | undefined;
  onSaved: (saved: BackupSettings) => void;
  onAccessLost: (error: unknown) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<BackupSettingsDraft | null>(() =>
    settings ? settingsToDraft(settings) : null,
  );
  const [fieldErrors, setFieldErrors] = useState<BackupSettingsFieldErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [toggleError, setToggleError] = useState<string>();
  const [savedNotice, setSavedNotice] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setDraft(settingsToDraft(settings));
    setFieldErrors({});
  }, [settings]);

  const dirty = Boolean(draft && settings) && isSettingsDirty(draft!, settings!);

  function openSettingsModal() {
    if (!settings) return;
    setDraft(settingsToDraft(settings));
    setFieldErrors({});
    setSaveError(undefined);
    setToggleError(undefined);
    setSavedNotice(undefined);
    setModalOpen(true);
  }

  function handleModalOpenChange(open: boolean) {
    if (saving) return;
    setModalOpen(open);
    if (!open && settings) {
      setDraft(settingsToDraft(settings));
      setFieldErrors({});
      setSaveError(undefined);
    }
  }

  async function handleQuickToggle(checked: boolean) {
    if (!settings || toggling || saving) return;
    setToggling(true);
    setToggleError(undefined);
    setSavedNotice(undefined);
    try {
      const saved = await api.request('saveAdminBackupSettings', {
        body: {
          enabled: checked,
          times: settings.times,
          keepAllDays: settings.keepAllDays,
          keepDailyDays: settings.keepDailyDays,
          keepWeeklyDays: settings.keepWeeklyDays,
          keepLatest: settings.keepLatest,
        },
      });
      setDraft(settingsToDraft(saved));
      setSavedNotice(
        saved.enabled
          ? 'Jadwal cadangan otomatis diaktifkan.'
          : 'Jadwal cadangan otomatis dimatikan.',
      );
      onSaved(saved);
    } catch (err) {
      if (isAccessLost(err)) {
        onAccessLost(err);
      } else {
        setToggleError(errorMessage(err));
      }
    } finally {
      setToggling(false);
    }
  }

  function updateDraft(next: BackupSettingsDraft) {
    setDraft(next);
    setSaveError(undefined);
  }

  function handleTimeChange(index: number, value: string) {
    if (!draft) return;
    const nextTimes = draft.times.map((t, i) => (i === index ? value : t));
    setFieldErrors((prev) => ({ ...prev, times: undefined }));
    updateDraft({ ...draft, times: nextTimes });
  }

  function handleAddTime() {
    if (!draft || draft.times.length >= 6) return;
    const nextTimes = [...draft.times, pickNextTime(draft.times)];
    setFieldErrors((prev) => ({ ...prev, times: undefined }));
    updateDraft({ ...draft, times: nextTimes });
  }

  function handleRemoveTime(index: number) {
    if (!draft || draft.times.length <= 1) return;
    const nextTimes = draft.times.filter((_, i) => i !== index);
    setFieldErrors((prev) => ({ ...prev, times: undefined }));
    updateDraft({ ...draft, times: nextTimes });
  }

  function handleRetentionChange(key: 'keepAllDays' | 'keepDailyDays' | 'keepWeeklyDays' | 'keepLatest', value: string) {
    if (!draft) return;
    const cleared: Record<typeof key, (keyof BackupSettingsFieldErrors)[]> = {
      keepAllDays: ['keepAllDays', 'keepDailyDays'],
      keepDailyDays: ['keepDailyDays', 'keepWeeklyDays'],
      keepWeeklyDays: ['keepWeeklyDays'],
      keepLatest: ['keepLatest'],
    };
    setFieldErrors((prev) => ({ ...prev, ...Object.fromEntries(cleared[key].map((k) => [k, undefined])) }));
    updateDraft({ ...draft, [key]: value });
  }

  function handleReset() {
    if (!settings) return;
    setDraft(settingsToDraft(settings));
    setFieldErrors({});
    setSaveError(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;

    const result = validateBackupSettings(draft);
    if (!result.ok) {
      setFieldErrors(result.errors);
      return;
    }

    setFieldErrors({});
    setSaveError(undefined);
    setSaving(true);
    try {
      const saved = await api.request('saveAdminBackupSettings', { body: result.body });
      setDraft(settingsToDraft(saved));
      setModalOpen(false);
      setSavedNotice('Pengaturan jadwal dan batas simpan berhasil disimpan.');
      onSaved(saved);
    } catch (err) {
      if (isAccessLost(err)) {
        onAccessLost(err);
      } else {
        setSaveError(errorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

  return {
    modalOpen, draft, fieldErrors, saveError, toggleError, savedNotice, saving, toggling, dirty,
    openSettingsModal, handleModalOpenChange, handleQuickToggle, updateDraft, handleTimeChange,
    handleAddTime, handleRemoveTime, handleRetentionChange, handleReset, handleSubmit,
  };
}
