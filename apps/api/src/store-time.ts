/** "Today" is a date in the store's own time zone (stored per store, default Asia/Jakarta). */
export function todayIn(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Is the store open now? Days run 1 (Senin) to 7 (Minggu), hours are "HH:MM" in the store's own time zone. Null when it has no hours. */
export function isOpenAt(hours: { open: string; close: string; days: number[] } | null, timeZone: string, now: Date): boolean | null {
  if (!hours) return null;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
  const time = `${get('hour')}:${get('minute')}`;
  return hours.days.includes(day) && time >= hours.open && time < hours.close;
}

/** DECIMAL columns come back as "40.000"; the API sends "40". */
export function trimDecimal(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}
