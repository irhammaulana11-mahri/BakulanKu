import { z } from 'zod';

// Zod v4 JIT compiles schemas with `new Function()`, which triggers `script-src` eval violations under strict CSP.
z.config({ jitless: true });
