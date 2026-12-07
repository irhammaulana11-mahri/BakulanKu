export const SCHEDULED_QUEUE = 'scheduled';

export interface ScheduledTask {
  /** Cron pattern, evaluated in Asia/Jakarta. */
  pattern: string;
  run: () => Promise<void>;
}

/** Tasks are registered here as features arrive (billing reminders, trial expiry). */
export const scheduledTasks: Record<string, ScheduledTask> = {};
