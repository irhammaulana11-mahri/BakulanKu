import { CircleAlert } from 'lucide-react';

/** An error that belongs to a whole form, announced to screen readers as soon as it appears. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-destructive bg-card p-3 font-semibold text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      {message}
    </p>
  );
}
