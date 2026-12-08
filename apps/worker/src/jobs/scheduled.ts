import { loggableError, type Database } from '@bakulanku/db';
import { sql } from 'drizzle-orm';

export const SCHEDULED_QUEUE = 'scheduled';

/** The log line for a failed task. Database errors carry query values, so they are stripped first (CLAUDE.md rule 10). */
export const describeFailure = (jobId: string | undefined, error: unknown): string =>
  `[${SCHEDULED_QUEUE}] job ${jobId} failed: ${JSON.stringify(loggableError(error), ['type', 'name', 'message', 'code', 'table', 'constraint', 'query', 'stack'])}`;

export interface ScheduledTask {
  /** Cron pattern, evaluated in Asia/Jakarta. */
  pattern: string;
  run: () => Promise<void>;
}

/** Tasks are registered here as features arrive (billing reminders, trial expiry). */
export const scheduledTasks = (db: Database, log: (line: string) => void = console.log): Record<string, ScheduledTask> => ({
  bersihkan_data: {
    pattern: '30 2 * * *',
    // The database function holds the retention periods; only counts come back, never the data.
    run: async () => {
      const [row] = (await db.execute(sql`select bersihkan_data_kedaluwarsa() as hasil`)).rows;
      const { sesi, pendaftaran } = row!.hasil as { sesi: number; pendaftaran: number };
      log(`Data lama dibersihkan: ${sesi} sesi, ${pendaftaran} pendaftaran`);
    },
  },
});
