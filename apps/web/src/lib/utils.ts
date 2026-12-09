import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// `shadow-card` is a token of ours (globals.css): tell tailwind-merge it belongs to the shadow group, so
// `shadow-sm` or `shadow-none` passed to a Card replaces it instead of piling up next to it.
const twMerge = extendTailwindMerge({ extend: { classGroups: { shadow: [{ shadow: ['card'] }] } } });

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
