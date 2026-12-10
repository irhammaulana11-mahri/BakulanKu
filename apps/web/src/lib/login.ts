import { OTP_LENGTH } from '@bakulanku/shared';

const ORIGIN = 'http://this.site';

/** The platform admin's own sign-in page: the same sign-in, on a link that is not the public one. */
export const ADMIN_LOGIN = '/admin/masuk';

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
  if (url.origin !== ORIGIN || url.pathname.startsWith('//') || url.pathname === '/masuk' || url.pathname === ADMIN_LOGIN || url.pathname.startsWith(`${ADMIN_LOGIN}/`)) return home;
  return `${url.pathname}${url.search}`;
}

/** After an admin sign-in: only somewhere under /admin is followed, and a person who is not an admin lands on the admin gate. */
export function destinationAfterAdminLogin(next: string | null): string {
  const target = destinationAfterLogin({ isPlatformAdmin: true }, next);
  return target === '/admin' || target.startsWith('/admin/') || target.startsWith('/admin?') ? target : '/admin';
}

export const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, OTP_LENGTH);

export const secondsLeft = (deadline: number, now: number) => Math.max(0, Math.ceil((deadline - now) / 1000));
