'use client';

import { useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * False in the server HTML and until React takes over. Forms keep their submit button disabled until
 * then, so a quick tap on a slow phone never makes the browser submit the page by itself.
 */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);
