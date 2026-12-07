import { OTP_LENGTH } from '@bakulanku/shared';

const ORIGIN = 'http://this.site';

/**
 * Where to go after signing in. `next` comes from the address bar, so only a path on this site is
 * followed: anything else could send a signed-in person to a look-alike page.
 */
export function destinationAfterLogin(user: { isPlatformAdmin: boolean }, next: string | null): string {
  const home = user.isPlatformAdmin ? '/admin' : '/pedagang/pesanan';
  if (!next?.startsWith('/')) return home;
  let url: URL;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    // A malformed `next` must not strand someone whose code was already used.
    return home;
  }
  if (url.origin !== ORIGIN || url.pathname.startsWith('//') || url.pathname === '/masuk') return home;
  return `${url.pathname}${url.search}`;
}

export const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, OTP_LENGTH);

export const secondsLeft = (deadline: number, now: number) => Math.max(0, Math.ceil((deadline - now) / 1000));
