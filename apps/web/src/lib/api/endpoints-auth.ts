/** Sign-in, session and merchant registration routes. */
import { apiSchema as s } from '@bakulanku/shared';
import type { Endpoint } from './endpoint-types';

export const authEndpoints = {
  /* auth */
  requestOtp: { method: 'POST', path: '/v1/auth/otp/request', body: s.otpRequestBody, response: s.otpSent },
  adminLogin: { method: 'POST', path: '/v1/admin/auth/login', body: s.adminLoginBody, response: s.sessionResponse },
  verifyOtp: { method: 'POST', path: '/v1/auth/otp/verify', body: s.otpVerifyBody, response: s.sessionResponse },
  requestReauth: { method: 'POST', path: '/v1/auth/reauth/request', response: s.otpSent },
  verifyReauth: { method: 'POST', path: '/v1/auth/reauth/verify', body: s.reauthBody, response: s.reauthDone },
  logout: { method: 'POST', path: '/v1/auth/logout' },
  logoutAll: { method: 'POST', path: '/v1/auth/logout-all' },
  listSignedInDevices: { method: 'GET', path: '/v1/auth/sessions', response: s.signedInDeviceList },
  endSignedInDevice: { method: 'DELETE', path: '/v1/auth/sessions/:sessionId', params: s.params.sessionId },
  getMe: { method: 'GET', path: '/v1/me', response: s.meResponse },
  updateMe: { method: 'PATCH', path: '/v1/me', body: s.userProfileBody, response: s.userSchema },

  /* merchant registration */
  listMarkets: { method: 'GET', path: '/v1/markets', response: s.marketList },
  createRegistration: {
    method: 'POST', path: '/v1/merchant-registrations', body: s.registrationBody, response: s.registrationCreated,
  },
  merchantRegistrationPhoto: {
    method: 'POST', path: '/v1/merchant-registrations/:registrationId/photo', params: s.params.registrationId, body: s.stallPhotoBody,
  },
  resendRegistrationOtp: {
    method: 'POST', path: '/v1/merchant-registrations/:registrationId/otp', params: s.params.registrationId, response: s.otpSent,
  },
  verifyRegistration: {
    method: 'POST', path: '/v1/merchant-registrations/:registrationId/verify', params: s.params.registrationId,
    body: s.registrationVerifyBody, response: s.registrationStatus,
  },
  getRegistration: {
    method: 'GET', path: '/v1/merchant-registrations/:registrationId', params: s.params.registrationId, response: s.registrationStatus,
  },
} as const satisfies Record<string, Endpoint>;
