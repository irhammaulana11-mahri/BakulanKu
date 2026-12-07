import { NOTIFICATION_QUEUE, phoneSchema } from '@bakulanku/shared';
import type { WhatsAppSender } from '@bakulanku/wa';
import { z } from 'zod';

export { NOTIFICATION_QUEUE };

export const notificationJobSchema = z.object({ to: phoneSchema, text: z.string().min(1).max(4096) });

export async function handleNotification(data: unknown, sender: WhatsAppSender): Promise<void> {
  await sender.sendText(notificationJobSchema.parse(data));
}
