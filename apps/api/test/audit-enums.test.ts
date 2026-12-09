/** The admin audit contract lists the categories and results by hand; the database enums must say the same. */
import { describe, expect, it } from 'vitest';
import { AUDIT_CATEGORIES, AUDIT_RESULTS } from '@bakulanku/shared';
import * as s from '../../../packages/db/src/schema';

describe('audit enums', () => {
  it('match the shared constants', () => {
    expect([...s.auditCategory.enumValues]).toEqual([...AUDIT_CATEGORIES]);
    expect([...s.auditResult.enumValues]).toEqual([...AUDIT_RESULTS]);
  });
});
