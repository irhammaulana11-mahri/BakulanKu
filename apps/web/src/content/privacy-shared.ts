import { NOTIFICATION_JOB_OPTIONS, OTP_TTL_SECONDS, SESSION_RULES } from '@bakulanku/shared';

// Session lengths come from the same table the API enforces (`SESSION_RULES`), so the text cannot drift from it.
export const duration = (hours: number) => (hours % 24 === 0 ? `${hours / 24} hari` : `${hours} jam`);
export const sessionText = (policy: keyof typeof SESSION_RULES) => {
  const { idleMinutes, maxHours } = SESSION_RULES[policy];
  return idleMinutes === null
    ? `${duration(maxHours)}, atau sampai Anda keluar.`
    : `${duration(maxHours)}, dan berakhir lebih cepat bila ${idleMinutes} menit tidak ada aktivitas.`;
};
export const OTP_MINUTES = OTP_TTL_SECONDS / 60;
export const FAILED_MESSAGE_MINUTES = NOTIFICATION_JOB_OPTIONS.removeOnFail.age / 60;
