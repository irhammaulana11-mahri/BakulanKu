import { ApiError, isLoginRequired } from '@/lib/api';

/** Signed out, or the authenticator code has run out: the admin screen has to check again. */
export const isAccessLost = (error: unknown) =>
  isLoginRequired(error) || (error instanceof ApiError && error.code === 'perlu_totp');
