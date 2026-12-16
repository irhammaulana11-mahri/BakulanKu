# Gratis Ongkir Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a pedagang offer delivery (their own courier, no third party) within a radius they set, free or at a flat fee, with new buyers forced to prepay and repeat online buyers allowed COD — with no new order status.

**Architecture:** New columns on `toko` (delivery settings) and `pesanan` (delivery details, frozen at order creation), a new `SECURITY DEFINER` SQL function for the "repeat online buyer" check (RLS hides `pesanan` rows from the anonymous order-creation context), and a pure `distanceKm` helper shared by the API (authoritative) and the web checkout (live preview). No new routes: existing `PATCH .../profile`, `POST /v1/stores/:slug/orders`, and the order-view endpoints grow new fields.

**Tech Stack:** Fastify 5 + zod (`apps/api`), Drizzle + PostgreSQL 16 (`packages/db`), Next.js App Router (`apps/web`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-gratis-ongkir-design.md`

## Global Constraints

- Money is `BIGINT` rupiah, never float; use `rupiahSchema`/`money()` helpers, never compute with floats.
- No new order status; the existing flow (`baru → diterima → disiapkan → siap_diambil → selesai`) is reused as-is.
- A pedagang may turn on `bisa_kirim` only if the store already has a map point (`lintang`/`bujur`) **and** already passes `toko_bisa_bayar_di_muka` (QRIS or bank account configured) — both checked in the same `PATCH .../profile` validation.
- "Pembeli lama" (COD-eligible) = phone number with **> 3** completed (`status = 'selesai'`) **online** orders at that store; Kasir sales (`sumber = 'kasir'`) never count.
- Delivery fee and distance are computed and frozen on the order at creation time; later changes to the store's radius/fee never alter existing orders.
- The client is never trusted for the delivery fee: the API recomputes `distanceKm` and the fee itself from the store's current settings at order-creation time.
- Migration file is hand-written SQL (not `drizzle-kit generate`, which has been out of sync with the schema since migration 0045) with a matching `packages/db/migrations/meta/_journal.json` entry.
- Any sensitive/DB/schema change in this plan only runs after the product owner has approved this plan and separately approves running the migration.
- All user-visible text is casual Bahasa Indonesia, "Anda" never "kamu".

## Review Focus

- **A store with `bisa_kirim = true` whose owner later clears its map point or QRIS/account**: the design only gates *turning on* delivery, not keeping it on. Decide in Task 5 whether this needs a re-check (recommended: no re-check needed for this plan — out of spec — but a pesanan-creation-time distance check against a now-null store point must not crash; add a defensive 409 instead of a 500).
- **A phone number whose only "selesai" orders are all at a *different* store**: `riwayat_selesai_pembeli` must count only orders at `p_toko`, not the phone's history anywhere — easy to get backwards when copying the `ringkasan_ulasan_toko` pattern.
- **A delivery order whose distance is exactly equal to the radius** (boundary, not strictly greater): the spec says "melebihi radius" (exceeds) is refused, so exactly-at-radius must be accepted, not refused.
- **A buyer who omits `delivery` entirely in `createOrderBody`** (existing clients, old app versions): must default cleanly to `ambil_sendiri` with no address required, not fail validation.
- **A pesanan that was already `kirim` before the owner turns `bisa_kirim` off**: existing in-flight delivery orders must keep showing their delivery info and keep working through to `selesai`; turning the toggle off must not be read anywhere as "this order is now pickup".

---

## File Structure

- `packages/shared/src/geo.ts` (new) — `distanceKm`, pure, no I/O.
- `packages/shared/test/geo.test.ts` (new)
- `packages/shared/src/messages.ts` (modify) — `readyForDeliveryMessage`.
- `packages/shared/test/messages.test.ts` (modify)
- `packages/shared/src/api.ts` (modify) — `storeDeliveryInfo`, `orderDelivery` schemas, and their use in `storeProfile`, `storeProfileBody`, `adminStore`, `publicStore`, `storeSearchResult`, `createOrderBody`, `order`.
- `packages/shared/test/api.test.ts` (modify)
- `packages/shared/src/index.ts` (modify) — `export * from './geo';`
- `packages/db/migrations/00XX_pengiriman_toko.sql` (new, exact number = next free one in `packages/db/migrations/`)
- `packages/db/migrations/meta/_journal.json` (modify)
- `packages/db/src/schema.ts` (modify) — new columns on `stores` and `orders`.
- `apps/api/src/routes/store-settings.ts` (modify) — `profileOf`, `PATCH .../profile` validation + audit.
- `apps/api/test/store-profile.test.ts` (modify)
- `apps/api/src/routes/buyer-orders.ts` (modify) — `viewOrder`, `POST /v1/stores/:slug/orders`.
- `apps/api/test/order-delivery.test.ts` (new)
- `apps/api/src/routes/merchant-orders.ts` (modify) — `views`, `settle`, direct-accept path, `message`.
- `apps/api/test/merchant-orders.test.ts` (modify)
- `apps/api/src/routes/public-store.ts` (modify) — `findStore`, `GET /v1/search/stores`'s row mapping.
- `apps/api/test/public-catalog.test.ts`, `apps/api/test/store-search.test.ts` (modify)
- `apps/web/src/lib/buyer/catalog.ts` (modify) — `CheckoutFormValues`, `validateCheckout`, `buildCreateOrderBody`.
- `apps/web/test/catalog.test.ts` (new, or add to existing buyer-catalog test file if one exists — check `apps/web/test/` first)
- `apps/web/src/components/buyer/cart-sheet.tsx` (modify) — delivery method picker, map, fee preview.
- `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx` (modify) — "Pengiriman" section.
- `apps/web/src/components/buyer/order-status-view.tsx`, `apps/web/src/components/merchant/orders/order-detail.tsx` (modify) — delivery info display.
- `apps/web/e2e/*.spec.ts` fixtures touching `order`/`merchantOrder`/`publicStore`/`storeSearchResult`/`adminStore` (modify, as in the two prior features — grep for the affected schema's test fixtures).
- `docs/handoff.md`, `docs/openapi.json`, `docs/api.md` (modify, at the end).

---

### Task 1: `distanceKm` pure helper

**Files:**
- Create: `packages/shared/src/geo.ts`
- Modify: `packages/shared/src/index.ts` (add `export * from './geo';`)
- Test: `packages/shared/test/geo.test.ts`

**Interfaces:**
- Produces: `distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number` — great-circle (haversine) distance in kilometres, unrounded. Used by Task 6 (API, authoritative) and Task 10 (web, live preview).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { distanceKm } from '../src/geo';

describe('distanceKm', () => {
  it('is zero at the same point', () => {
    expect(distanceKm({ latitude: -7.25, longitude: 112.75 }, { latitude: -7.25, longitude: 112.75 })).toBe(0);
  });
  it('is about 111 km for one degree of longitude at the equator', () => {
    const d = distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 });
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });
  it('does not care about the order of the two points', () => {
    const a = { latitude: -7.2575, longitude: 112.7521 };
    const b = { latitude: -7.3, longitude: 112.8 };
    expect(distanceKm(a, b)).toBeCloseTo(distanceKm(b, a), 10);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bakulanku/shared test -- geo.test.ts`
Expected: FAIL with "Cannot find module '../src/geo'"

- [ ] **Step 3: Implement `distanceKm` in `packages/shared/src/geo.ts`**

Standard haversine formula, earth radius 6371 km. No other exports in this file.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bakulanku/shared test -- geo.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/geo.ts packages/shared/src/index.ts packages/shared/test/geo.test.ts
git commit -m "feat(shared): distanceKm, a pure haversine helper for delivery radius"
```

---

### Task 2: `readyForDeliveryMessage`

**Files:**
- Modify: `packages/shared/src/messages.ts` (near the existing `readyForPickupMessage`)
- Test: `packages/shared/test/messages.test.ts`

**Interfaces:**
- Consumes: the file's existing `OrderMessageInput` type and `inline()` helper (used by `readyForPickupMessage`, same file).
- Produces: `readyForDeliveryMessage({ storeName, orderNumber, pickupCode }: OrderMessageInput & { pickupCode: string }): string`. Same signature as `readyForPickupMessage` (reuses the pickup code as the delivery-handoff code, per the design doc's "bukti kirim selesai" decision) so Task 7 can pick between the two with no other change. Must throw the same `RangeError('Pickup code has the wrong format')` for a malformed code (reuse the existing `PICKUP_CODE` regex in this file).

- [ ] **Step 1: Write the failing test**

```ts
it('tells a delivery buyer a courier is bringing it, with the same code as pickup', () => {
  const text = readyForDeliveryMessage({ storeName: 'Warung Bu Sri', orderNumber: 'BK-ABC123', pickupCode: 'AB12' });
  expect(text).toContain('Warung Bu Sri');
  expect(text).toContain('BK-ABC123');
  expect(text).toContain('AB12');
  expect(text).not.toMatch(/datang|ambil di/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bakulanku/shared test -- messages.test.ts -t "courier"`
Expected: FAIL with "readyForDeliveryMessage is not a function"

- [ ] **Step 3: Implement `readyForDeliveryMessage` in `packages/shared/src/messages.ts`**

Mirror `readyForPickupMessage`'s structure and the same `PICKUP_CODE.test` guard. Wording: pesanan sedang diantar kurir ke lokasi Anda; sebutkan kode ini ke kurir saat barang sampai.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bakulanku/shared test -- messages.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/messages.ts packages/shared/test/messages.test.ts
git commit -m "feat(shared): WA message for a delivery order turning ready, separate from pickup's"
```

---

### Task 3: Zod schema additions (`packages/shared/src/api.ts`)

**Files:**
- Modify: `packages/shared/src/api.ts`
- Test: `packages/shared/test/api.test.ts`

**Interfaces:**
- Produces:
  - `storeDeliveryInfo = z.object({ enabled: z.boolean(), radiusKm: z.number().nullable(), fee: rupiahSchema })` — used as `delivery` field's type in `storeProfile`, `adminStore`, `publicStore`, and each item of `storeSearchResult.items`.
  - `storeProfileBody` gains optional `delivery: z.object({ enabled: z.boolean(), radiusKm: z.number().positive().max(50).nullable(), fee: rupiahSchema }).optional()`, plus a `.refine` on the whole schema: when `delivery` is present and `delivery.enabled === true`, `delivery.radiusKm` must not be `null` (message: `'Radius wajib diisi kalau pengiriman dinyalakan.'`).
  - `createOrderBody` gains `delivery: z.object({ method: z.enum(['ambil_sendiri', 'kirim']), address: z.string().trim().max(200).optional(), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional() }).refine((d) => d.method === 'ambil_sendiri' || (d.address !== undefined && d.latitude !== undefined && d.longitude !== undefined), 'Alamat dan titik lokasi wajib diisi untuk pesanan kirim.').default({ method: 'ambil_sendiri' })`.
  - `orderDelivery = z.object({ method: z.enum(['ambil_sendiri', 'kirim']), address: z.string().nullable(), latitude: z.number().nullable(), longitude: z.number().nullable(), distanceKm: z.number().nullable(), fee: rupiahSchema })`, used as `order`'s new `delivery: orderDelivery` field (not nullable — `method` alone tells whether the rest is null). `merchantOrder` inherits it unchanged (it extends `order`, does not omit `delivery`).

- [ ] **Step 1: Write the failing tests**

```ts
describe('delivery', () => {
  it('order creation defaults to pickup, no address needed', () => {
    expect(api.createOrderBody.parse(order(line)).delivery).toEqual({ method: 'ambil_sendiri' });
  });
  it('a delivery order needs an address and a point', () => {
    expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'kirim' } })).toBe(false);
    expect(accepts(api.createOrderBody, { ...order(line), delivery: { method: 'kirim', address: 'Jl. Mawar 1', latitude: -7.1, longitude: 112.7 } })).toBe(true);
  });
  it('turning delivery on needs a radius', () => {
    expect(accepts(api.storeProfileBody, { delivery: { enabled: true, radiusKm: null, fee: 0 } })).toBe(false);
    expect(accepts(api.storeProfileBody, { delivery: { enabled: true, radiusKm: 3, fee: 0 } })).toBe(true);
    expect(accepts(api.storeProfileBody, { delivery: { enabled: false, radiusKm: null, fee: 0 } })).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bakulanku/shared test -- api.test.ts -t delivery`
Expected: FAIL (`delivery` is `undefined`, or the schemas reject known-good input)

- [ ] **Step 3: Implement the schemas in `packages/shared/src/api.ts`**

Add `storeDeliveryInfo` near `ratingSummary` (same area, same kind of small shared object). Add `delivery: storeDeliveryInfo` to `storeProfile`, `adminStore`, `publicStore`, and each item of `storeSearchResult.items`. Add the `delivery` field and refine to `storeProfileBody` and `createOrderBody` as specified above. Add `orderDelivery` next to `order` and reference it from `order`'s field list.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bakulanku/shared test -- api.test.ts`
Expected: PASS, and the full shared test suite still passes (`pnpm --filter @bakulanku/shared test`).

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/api.ts packages/shared/test/api.test.ts
git commit -m "feat(shared): delivery fields on store profile, order, and search/admin schemas"
```

---

### Task 4: Database migration

**Files:**
- Create: `packages/db/migrations/00XX_pengiriman_toko.sql` (use the next free number after the highest existing file in `packages/db/migrations/`)
- Modify: `packages/db/migrations/meta/_journal.json`
- Modify: `packages/db/src/schema.ts`

**Interfaces:**
- Produces, on `stores` (Drizzle properties, exact names other tasks use): `deliveryEnabled: boolean('bisa_kirim')`, `deliveryRadiusKm: numeric('radius_kirim_km', { precision: 5, scale: 2 })`, `deliveryFee: money('biaya_kirim')` (reuse the file's existing `money` helper).
- Produces, on `orders`: `deliveryMethod: text('metode_kirim')`, `deliveryAddress: text('alamat_kirim')`, `deliveryLatitude: numeric('lintang_kirim', { precision: 9, scale: 6 })`, `deliveryLongitude: numeric('bujur_kirim', { precision: 9, scale: 6 })`, `deliveryDistanceKm: numeric('jarak_kirim_km', { precision: 6, scale: 2 })`, `deliveryFee: money('biaya_kirim')`.
- Produces, as SQL: function `riwayat_selesai_pembeli(p_toko uuid, p_no_wa text) returns int`, `SECURITY DEFINER`, counting `pesanan` rows where `toko_id = p_toko and no_wa_pembeli = p_no_wa and status = 'selesai' and sumber <> 'kasir'`. `GRANT EXECUTE ... TO bakulanku_app`.
- Produces, as SQL: `GRANT UPDATE (bisa_kirim, radius_kirim_km, biaya_kirim) ON toko TO bakulanku_app;` (pattern from `0043_toko_location_grant.sql`).

This task has no test of its own — it is proven by every later task's tests running against a freshly migrated throwaway database (`createTestDatabase()` applies every migration file). Do not skip Step 2.

- [ ] **Step 1: Write the migration SQL**

```sql
ALTER TABLE toko
  ADD COLUMN bisa_kirim boolean NOT NULL DEFAULT false,
  ADD COLUMN radius_kirim_km numeric(5, 2),
  ADD COLUMN biaya_kirim bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE pesanan
  ADD COLUMN metode_kirim text NOT NULL DEFAULT 'ambil_sendiri' CHECK (metode_kirim IN ('ambil_sendiri', 'kirim')),
  ADD COLUMN alamat_kirim text,
  ADD COLUMN lintang_kirim numeric(9, 6),
  ADD COLUMN bujur_kirim numeric(9, 6),
  ADD COLUMN jarak_kirim_km numeric(6, 2),
  ADD COLUMN biaya_kirim bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
GRANT UPDATE (bisa_kirim, radius_kirim_km, biaya_kirim) ON toko TO bakulanku_app;
--> statement-breakpoint
CREATE FUNCTION riwayat_selesai_pembeli(p_toko uuid, p_no_wa text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*)::int FROM pesanan
   WHERE toko_id = p_toko AND no_wa_pembeli = p_no_wa AND status = 'selesai' AND sumber <> 'kasir'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION riwayat_selesai_pembeli(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION riwayat_selesai_pembeli(uuid, text) TO bakulanku_app;
```

Check the actual highest-numbered file in `packages/db/migrations/` first (it was `0051` as of the rating-toko feature; this one is likely `0052`, but confirm) and name the file to match, e.g. `0052_pengiriman_toko.sql`.

- [ ] **Step 2: Add the `meta/_journal.json` entry**

Copy the shape of the `0051` entry (or whichever is the last one), incrementing `idx` and using this file's name and a fresh timestamp — follow the exact fields the last few entries use.

- [ ] **Step 3: Add the Drizzle columns to `packages/db/src/schema.ts`**

Add the six `orders` properties and three `stores` properties listed in Interfaces, next to each table's existing similar columns (e.g. `latitude`/`longitude` on `stores`, `pickupCode` on `orders`).

- [ ] **Step 4: Run the full API test suite to confirm the migration applies cleanly**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- store-profile.test.ts`
Expected: PASS (unchanged tests still pass; this only proves the migration doesn't break anything yet, since nothing uses the new columns)

- [ ] **Step 5: Commit**

```bash
git add packages/db/migrations/00XX_pengiriman_toko.sql packages/db/migrations/meta/_journal.json packages/db/src/schema.ts
git commit -m "feat(db): delivery columns on toko/pesanan, and riwayat_selesai_pembeli"
```

---

### Task 5: `PATCH .../profile` delivery settings

**Files:**
- Modify: `apps/api/src/routes/store-settings.ts`
- Test: `apps/api/test/store-profile.test.ts`

**Interfaces:**
- Consumes: Task 3's `storeProfileBody.delivery`, Task 4's `s.stores.deliveryEnabled/deliveryRadiusKm/deliveryFee`, the existing `toko_bisa_bayar_di_muka(uuid)` SQL function (already used in `buyer-orders.ts`, same calling pattern: `tx.execute<{ ok: boolean }>(sql\`select toko_bisa_bayar_di_muka(${storeId}) as ok\`)`).
- Produces: `profileOf()`'s returned object gains `delivery: { enabled, radiusKm: number | null, fee }` (so `GET .../profile` and the handler's own `before`/`after` both carry it). `PATCH .../profile` refuses `delivery.enabled = true` with 409 `lokasi_toko_belum_diisi` when the store's `latitude`/`longitude` are null, and 409 `bayar_di_muka_belum_diatur` when `toko_bisa_bayar_di_muka` is false — both checked only when the body actually sets `delivery.enabled = true` (turning it off, or leaving it unset, never triggers these checks). The reverse case also matters (Review Focus): when the store's `deliveryEnabled` is **already** true (from a prior call) and this request would clear its location (`body.latitude === null` or `body.longitude === null`), refuse 409 `nonaktifkan_kirim_dulu` — a store cannot end up with delivery on and no point.

- [ ] **Step 1: Write the failing tests**

```ts
it('refuses to turn delivery on without a map point', async () => {
  const res = await patchProfile(A, { delivery: { enabled: true, radiusKm: 3, fee: 0 } });
  expect(res.statusCode).toBe(409);
  expect(res.json().error.code).toBe('lokasi_toko_belum_diisi');
});
it('refuses to turn delivery on without QRIS/rekening', async () => {
  await t.owner.db.update(s.stores).set({ latitude: '-7.250000', longitude: '112.750000' }).where(eq(s.stores.id, A.storeId));
  await t.owner.db.delete(s.storeQris).where(eq(s.storeQris.storeId, A.storeId));
  const res = await patchProfile(A, { delivery: { enabled: true, radiusKm: 3, fee: 0 } });
  expect(res.statusCode).toBe(409);
  expect(res.json().error.code).toBe('bayar_di_muka_belum_diatur');
});
it('turns delivery on once location and prepayment are ready, and reads it back', async () => {
  await t.owner.db.update(s.stores).set({ latitude: '-7.250000', longitude: '112.750000' }).where(eq(s.stores.id, A.storeId));
  const res = await patchProfile(A, { delivery: { enabled: true, radiusKm: 3, fee: 2000 } });
  expect(res.statusCode, res.body).toBe(200);
  expect(res.json().delivery).toEqual({ enabled: true, radiusKm: 3, fee: 2000 });
});
it('turning delivery off needs no location or prepayment', async () => {
  const res = await patchProfile(A, { delivery: { enabled: false, radiusKm: null, fee: 0 } });
  expect(res.statusCode, res.body).toBe(200);
});
it('refuses to clear the map point while delivery is already on', async () => {
  await t.owner.db.update(s.stores).set({ latitude: '-7.250000', longitude: '112.750000', deliveryEnabled: true, deliveryRadiusKm: '3.00' }).where(eq(s.stores.id, A.storeId));
  const res = await patchProfile(A, { latitude: null, longitude: null });
  expect(res.statusCode).toBe(409);
  expect(res.json().error.code).toBe('nonaktifkan_kirim_dulu');
});
```

Fold these into the existing `describe` block for `PATCH .../profile` in `apps/api/test/store-profile.test.ts`, reusing whatever helper that file already has for the PATCH call (check the file first — do not invent a second helper if `patchProfile` or equivalent already exists under another name).

- [ ] **Step 2: Run test to verify it fails**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- store-profile.test.ts -t delivery`
Expected: FAIL (`delivery` is `undefined` in the response, or the 409s never fire)

- [ ] **Step 3: Implement in `apps/api/src/routes/store-settings.ts`**

In `profileOf`, select the three new `s.stores` columns and map to `delivery: { enabled: row.deliveryEnabled, radiusKm: row.deliveryRadiusKm === null ? null : Number(row.deliveryRadiusKm), fee: row.deliveryFee }`. In the `PATCH .../profile` handler, before building `patch`: when `body.delivery?.enabled === true`, fetch the store's current `latitude`/`longitude` (via `before`, already computed earlier in the handler) and refuse via the existing `refuse()` closure if either is null (after applying this request's own `body.latitude`/`body.longitude` changes, if any, so a request that sets both a point and `delivery.enabled` in the same call succeeds); then run the same `toko_bisa_bayar_di_muka` check already used in `buyer-orders.ts` and refuse if false. Separately, when `before.delivery.enabled === true` (store already has delivery on) and this request would null the point (`body.latitude === null || body.longitude === null`), refuse 409 `nonaktifkan_kirim_dulu` before applying any patch. When `body.delivery` is present at all, set `patch.deliveryEnabled/deliveryRadiusKm/deliveryFee` from it — `deliveryRadiusKm` is a `numeric` column (default Drizzle string mode, same as this file's existing `latitude`/`longitude`), so write it as `body.delivery.radiusKm === null ? null : body.delivery.radiusKm.toFixed(2)`, matching this file's existing `body.latitude.toFixed(6)` pattern. Add a `changes.delivery` entry to the existing audit diff block, same style as `changes.point`.

- [ ] **Step 4: Run test to verify it passes**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- store-profile.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/store-settings.ts apps/api/test/store-profile.test.ts
git commit -m "feat(api): pedagang turns delivery on/off, with location and prepayment required"
```

---

### Task 6: Order creation and viewing with delivery

**Files:**
- Modify: `apps/api/src/routes/buyer-orders.ts`
- Test: `apps/api/test/order-delivery.test.ts` (new)

**Interfaces:**
- Consumes: Task 1's `distanceKm`, Task 3's `createOrderBody.delivery`/`orderDelivery`, Task 4's `riwayat_selesai_pembeli(uuid, text)` and the new `orders`/`stores` columns, the existing `toko_bisa_bayar_di_muka` pattern already in this file.
- Produces: `viewOrder()`'s returned object gains `delivery: { method, address, latitude, longitude, distanceKm, fee }` built from `order.deliveryMethod/deliveryAddress/deliveryLatitude/deliveryLongitude/deliveryDistanceKm/deliveryFee` (numeric columns come back as strings from Drizzle's numeric type here too — confirm by reading how `order.latitude` is handled elsewhere, e.g. `profileOf` in Task 5, and convert the same way with `Number(...)`, null-safe).

- [ ] **Step 1: Write the failing tests**

```ts
describe('ordering with delivery', () => {
  it('is refused when the store has not turned delivery on', async () => {
    const res = await order({ delivery: { method: 'kirim', address: 'Jl. Mawar 1', latitude: -7.26, longitude: 112.76 } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('pengiriman_tidak_tersedia');
  });
  it('is refused outside the store\'s delivery radius', async () => {
    // store at -7.250000,112.750000, radius 1 km, fee 0; buyer point ~10km away
    const res = await order({ delivery: { method: 'kirim', address: 'Jauh', latitude: -7.35, longitude: 112.85 } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('di_luar_jangkauan_kirim');
  });
  it('a new buyer (no history) must prepay for delivery', async () => {
    const res = await order({ paymentMethod: 'bayar_saat_ambil', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('wajib_bayar_dimuka_pelanggan_baru');
  });
  it('accepts a prepaid delivery order within radius, freezing the fee and distance', async () => {
    const res = await order({ paymentMethod: 'qris', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().order.delivery).toMatchObject({ method: 'kirim', address: 'Dekat', fee: 2000 });
    expect(res.json().order.estimatedTotal).toBe(itemsTotal + 2000);
  });
  it('a repeat online buyer (more than 3 completed orders here) may pick COD for delivery', async () => {
    // place and complete 4 prior online orders for the same phone, then:
    const res = await order({ buyerPhone: repeatPhone, paymentMethod: 'bayar_saat_ambil', delivery: { method: 'kirim', address: 'Dekat', latitude: -7.251, longitude: 112.751 } });
    expect(res.statusCode, res.body).toBe(201);
  });
  it('kasir sales at this phone number do not count toward "repeat buyer"', async () => {
    // four Kasir sales (sumber = 'kasir') for a phone that never ordered online, then the same check as above expects 409 wajib_bayar_dimuka_pelanggan_baru
  });
  it('a phone\'s completed history at a different store does not count here', async () => {
    // same phone has > 3 completed online orders at a second, separately created store; ordering delivery at THIS store with bayar_saat_ambil still gets 409 wajib_bayar_dimuka_pelanggan_baru
  });
  it('accepts a point exactly at the radius, refuses one just past it', async () => {
    // store radius 1.00 km; one buyer point at ~1.00 km (accepted, 201) and one at ~1.01 km (refused, 409 di_luar_jangkauan_kirim)
  });
  it('defaults to ambil_sendiri and needs no delivery fields', async () => {
    const res = await order({});
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().order.delivery).toEqual({ method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 });
  });
});
```

Write the actual `order()` helper, store setup (delivery enabled, radius, fee, location, QRIS already in the fixture), and the "4 prior completed orders" / "4 kasir sales" setup using the harness's own primitives (`h.store`, `h.request`, direct `t.owner.db.insert(s.orders)` for backdated history rows, matching the style already used in `order-review.test.ts`'s `ringkasan_ulasan_toko` tests for a very similar "build N prior rows" need).

- [ ] **Step 2: Run test to verify it fails**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- order-delivery.test.ts`
Expected: FAIL (the 409s never fire; `delivery` is undefined on the response)

- [ ] **Step 3: Implement in `apps/api/src/routes/buyer-orders.ts`**

In `POST /v1/stores/:slug/orders`, after the existing `wajib_bayar_di_muka`/`bayar_di_muka_belum_tersedia` checks and before `priceItems`, when `body.delivery.method === 'kirim'`:
1. Refuse 409 `pengiriman_tidak_tersedia` if `!store.deliveryEnabled`.
2. Compute `distanceKm({ latitude: Number(store.latitude), longitude: Number(store.longitude) }, { latitude: body.delivery.latitude!, longitude: body.delivery.longitude! })`; refuse 409 `di_luar_jangkauan_kirim` (message includes the radius) if it exceeds `Number(store.deliveryRadiusKm)` (accept exactly-equal, per Review Focus).
3. Call `riwayat_selesai_pembeli(store.id, body.buyerPhone)`; if the result is `<= 3` and `body.paymentMethod !== 'qris'`, refuse 409 `wajib_bayar_dimuka_pelanggan_baru`.
4. Pass the computed `deliveryMethod/deliveryAddress/deliveryLatitude/deliveryLongitude/deliveryDistanceKm/deliveryFee` (fee from `store.deliveryFee`, 0 for `ambil_sendiri`) into the `tx.insert(s.orders).values({...})` call, and add `deliveryFee` into the existing `sumRupiah([...])` call that computes `estimatedTotal`. `deliveryLatitude`/`deliveryLongitude`/`deliveryDistanceKm` are `numeric` columns (string mode, same as `stores.latitude`/`longitude`): write them as `body.delivery.latitude!.toFixed(6)`, `body.delivery.longitude!.toFixed(6)`, and `computedDistanceKm.toFixed(2)` respectively (all `null` for `ambil_sendiri`).

In `viewOrder()`, add the `delivery` field to the returned object as specified in Interfaces.

- [ ] **Step 4: Run test to verify it passes**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- order-delivery.test.ts`
Expected: PASS

- [ ] **Step 5: Run the full API suite to check nothing existing broke**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test`
Expected: all green; if any order-shaped fixture elsewhere fails because `delivery` is now a required field on the response, fix that fixture (same kind of fix as `review`/`rating` in the two prior features).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/routes/buyer-orders.ts apps/api/test/order-delivery.test.ts
git commit -m "feat(api): pesanan kirim — radius, biaya, dan syarat bayar di muka pembeli baru"
```

---

### Task 7: Merchant-side order views, totals, and the WA message

**Files:**
- Modify: `apps/api/src/routes/merchant-orders.ts`
- Test: `apps/api/test/merchant-orders.test.ts`

**Interfaces:**
- Consumes: Task 2's `readyForDeliveryMessage`, Task 6's `order.deliveryMethod` etc.
- Produces: `views()`'s per-order object gains `delivery` (same shape and source mapping as Task 6's `viewOrder`). The `settle()` function's `finalTotal` (line ~152, `sumRupiah(items.map((i) => i.finalSubtotal ?? 0))`) and the direct-accept path's `finalTotal` (line ~447, `sumRupiah(items.map((i) => i.estimatedSubtotal))`) both add `order.deliveryFee` into the summed array, so a confirmed delivery order's final total keeps including the delivery fee. The `message()` closure picks `readyForDeliveryMessage` instead of `readyForPickupMessage` when `order.deliveryMethod === 'kirim'`, same arguments.

- [ ] **Step 1: Write the failing tests**

```ts
it('shows delivery info on a merchant order, and includes the fee in the final total', async () => {
  // place a delivery order (as in Task 6), confirm price / direct-accept it, then:
  const res = await h.request('GET', `${M(storeId)}/orders/${orderId}`, cookie);
  expect(res.json().delivery).toMatchObject({ method: 'kirim', fee: 2000 });
  expect(res.json().finalTotal).toBe(itemsFinalTotal + 2000);
});
it('sends the delivery WA text, not the pickup one, when a delivery order becomes ready', async () => {
  // move a delivery order to siap_diambil, then check `h.sent` for text that does not match /datang|ambil di/i and does contain the pickup code
});
it('an in-flight delivery order keeps its delivery info and fee after the store turns delivery off', async () => {
  // place+accept a kirim order, then PATCH the store's profile to delivery.enabled = false, then re-fetch the order and confirm delivery.method is still 'kirim' and fee is unchanged
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- merchant-orders.test.ts -t delivery`
Expected: FAIL

- [ ] **Step 3: Implement in `apps/api/src/routes/merchant-orders.ts`**

Add `delivery` to `views()`'s returned object, same mapping as Task 6. In `settle()` and the direct-accept block, change the `finalTotal` calculation to include `order.deliveryFee` (`sumRupiah([...items.map(...), order.deliveryFee])`). In `message()`, branch on `order.deliveryMethod` before the existing `order.status === 'siap_diambil'` check: `if (order.status === 'siap_diambil') return order.deliveryMethod === 'kirim' ? readyForDeliveryMessage({ ...base, pickupCode: order.pickupCode! }) : readyForPickupMessage({ ...base, pickupCode: order.pickupCode! });`. Import `readyForDeliveryMessage` from `@bakulanku/shared` alongside the existing message imports.

- [ ] **Step 4: Run test to verify it passes**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- merchant-orders.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/merchant-orders.ts apps/api/test/merchant-orders.test.ts
git commit -m "feat(api): pedagang melihat info kirim, total akhir ikut biaya kirim, pesan WA kirim terpisah"
```

---

### Task 8: Public exposure of a store's delivery settings

**Files:**
- Modify: `apps/api/src/routes/public-store.ts`
- Test: `apps/api/test/public-catalog.test.ts`, `apps/api/test/store-search.test.ts`

**Interfaces:**
- Consumes: Task 4's `s.stores.deliveryEnabled/deliveryRadiusKm/deliveryFee`.
- Produces: `findStore()`'s returned object (used by `GET /v1/stores/:slug`) and `GET /v1/search/stores`'s per-row mapping both gain `delivery: { enabled, radiusKm: number | null, fee }`, same shape and null-handling as Task 5's `profileOf`.

- [ ] **Step 1: Write the failing tests**

```ts
it('shows the store\'s delivery settings publicly', async () => {
  await t.owner.db.update(s.stores).set({ deliveryEnabled: true, deliveryRadiusKm: '3.00', deliveryFee: 2000 }).where(eq(s.stores.id, storeId));
  const res = await h.app.inject({ method: 'GET', url: `/v1/stores/${slug}` });
  expect(res.json().delivery).toEqual({ enabled: true, radiusKm: 3, fee: 2000 });
});
```
(and the equivalent for `GET /v1/search/stores`, in `store-search.test.ts`, following that file's existing `Object.keys(item).sort()` pattern if present — add `'delivery'` to the expected key list)

- [ ] **Step 2: Run test to verify it fails**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- public-catalog.test.ts store-search.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement in `apps/api/src/routes/public-store.ts`**

Add the three columns to `findStore()`'s select and map to `delivery` as in Task 5. Do the same in the search-row mapping used by `GET /v1/search/stores`.

- [ ] **Step 4: Run test to verify it passes**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test -- public-catalog.test.ts store-search.test.ts`
Expected: PASS

- [ ] **Step 5: Run the full API suite**

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 pnpm --filter @bakulanku/api test`
Expected: all green (fix any other fixture now missing `delivery`, same as previous features)

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/routes/public-store.ts apps/api/test/public-catalog.test.ts apps/api/test/store-search.test.ts
git commit -m "feat(api): tampilkan pengaturan kirim toko di halaman toko publik dan pencarian"
```

---

### Task 9: Web checkout logic (`apps/web/src/lib/buyer/catalog.ts`)

**Files:**
- Modify: `apps/web/src/lib/buyer/catalog.ts`
- Test: check whether `apps/web/test/` already has a file testing this module (e.g. `catalog.test.ts` or `buyer-catalog.test.ts`); add to it if so, otherwise create `apps/web/test/catalog.test.ts`.

**Interfaces:**
- Consumes: Task 1's `distanceKm`, Task 3's `publicStore.delivery` shape (via `PublicStore['delivery']`).
- Produces: `CheckoutFormValues` gains `delivery: { method: 'ambil_sendiri' | 'kirim'; address: string; latitude: number | null; longitude: number | null }`. `validateCheckout` gains a `delivery` key in `CheckoutErrors` ("Tandai lokasi pengiriman di peta." when `method === 'kirim'` and `latitude`/`longitude` are null; "Di luar jangkauan pengiriman toko ini." when `store.delivery.enabled` and the computed `distanceKm` exceeds `store.delivery.radiusKm`) — so `validateCheckout`'s signature grows a `store: PublicStore` parameter. `buildCreateOrderBody` includes `delivery: values.delivery.method === 'kirim' ? { method: 'kirim', address: values.delivery.address.trim(), latitude: values.delivery.latitude!, longitude: values.delivery.longitude! } : { method: 'ambil_sendiri' }` in the returned body. New export `previewDeliveryFee(store: PublicStore, point: { latitude: number; longitude: number } | null): { ok: true; fee: number } | { ok: false; reason: 'di_luar_jangkauan' } | { ok: false; reason: 'belum_pilih_titik' }` for Task 10's live preview text.

- [ ] **Step 1: Write the failing tests**

```ts
describe('delivery checkout', () => {
  const storeWithDelivery = { ...store, delivery: { enabled: true, radiusKm: 2, fee: 3000 } };
  it('previewDeliveryFee: free/paid within radius, refused outside it', () => {
    expect(previewDeliveryFee(storeWithDelivery, { latitude: store.latitude!, longitude: store.longitude! })).toEqual({ ok: true, fee: 3000 });
    expect(previewDeliveryFee(storeWithDelivery, farAwayPoint)).toEqual({ ok: false, reason: 'di_luar_jangkauan' });
    expect(previewDeliveryFee(storeWithDelivery, null)).toEqual({ ok: false, reason: 'belum_pilih_titik' });
  });
  it('validateCheckout requires a point for delivery, and flags out-of-range', () => {
    const values = { ...EMPTY_FORM, delivery: { method: 'kirim', address: '', latitude: null, longitude: null } };
    expect(validateCheckout(values, lines, storeWithDelivery).delivery).toBeTruthy();
  });
  it('buildCreateOrderBody carries the delivery point through', () => {
    const values = { ...EMPTY_FORM, delivery: { method: 'kirim', address: 'Jl. Mawar', latitude: -7.1, longitude: 112.7 } };
    expect(buildCreateOrderBody(values, lines).delivery).toEqual({ method: 'kirim', address: 'Jl. Mawar', latitude: -7.1, longitude: 112.7 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bakulanku/web test -- catalog.test.ts -t delivery`
Expected: FAIL

- [ ] **Step 3: Implement in `apps/web/src/lib/buyer/catalog.ts`**

Add the `delivery` key to `CheckoutFormValues` and `EMPTY_FORM` (default `{ method: 'ambil_sendiri', address: '', latitude: null, longitude: null }`). Implement `previewDeliveryFee` using `distanceKm` from `@bakulanku/shared` and `store.latitude`/`store.longitude` (guard both null — a store with delivery off or no point never reaches this code from Task 10, but keep the guard). Extend `validateCheckout`'s signature to take `store: PublicStore` as a third parameter (after `lines`, before `now`, to keep `now` last since callers pass it positionally) and add the `delivery` check described in Interfaces. Extend `buildCreateOrderBody` as described.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bakulanku/web test -- catalog.test.ts`
Expected: PASS

- [ ] **Step 5: Run the full web unit test suite**

Run: `pnpm --filter @bakulanku/web test`
Expected: all green except for call sites of `validateCheckout` that now need the extra argument — fix those (Task 10 is one of them; fix it there, not here, if its test file is part of the full-suite run already broken by this signature change — otherwise note it and move on, Task 10 will fix its own call site).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/buyer/catalog.ts apps/web/test/catalog.test.ts
git commit -m "feat(web): logika checkout kirim — validasi titik, pratinjau ongkir, kirim ke API"
```

---

### Task 10: Checkout UI — delivery method, map, fee preview (`cart-sheet.tsx`)

**Files:**
- Modify: `apps/web/src/components/buyer/cart-sheet.tsx`
- Modify: `apps/web/e2e/*.spec.ts` fixtures that build a `PublicStore`-shaped object for `CartSheet`/`store-front` tests (grep for `acceptsPrepay` in `apps/web/e2e/` to find them all, same technique as the two prior features' fixture sweeps)

**Interfaces:**
- Consumes: Task 9's `CheckoutFormValues.delivery`/`previewDeliveryFee`/updated `validateCheckout` signature/`buildCreateOrderBody`, the existing `LocationPickerMap` component (`apps/web/src/components/profile/location-picker-map.tsx`, props `{ latitude, longitude, onChange, accuracyMeters? }`, used as-is, no changes).

- [ ] **Step 1: Manually verify the current checkout flow in the running app (no new automated test for this task — UI wiring, covered by Task 9's logic tests and the existing e2e suite's fixture updates)**

Run `pnpm dev`, open a store with `delivery.enabled` toggled on in a test DB row, and walk through: pickup still works unchanged; choosing "Kirim ke lokasi" shows the map (reusing `LocationPickerMap`), a live fee/"di luar jangkauan" line (from `previewDeliveryFee`), and blocks submit until a point is set or until it's in range; submitting sends the right `delivery` body (check the network request).

- [ ] **Step 2: Implement in `apps/web/src/components/buyer/cart-sheet.tsx`**

Only render the pickup-vs-delivery radio choice when `store.delivery.enabled`. On "Kirim ke lokasi", render `<LocationPickerMap latitude={form.delivery.latitude} longitude={form.delivery.longitude} onChange={(lat, lng) => updateForm('delivery', { ...form.delivery, latitude: lat, longitude: lng })} />` plus a free-text input for `delivery.address` (a label/note for the courier, typed by the buyer — not an autocomplete), and a line of text driven by `previewDeliveryFee(store, point)` ("Ongkir gratis" / "Ongkir Rp X" / "Di luar jangkauan pengiriman toko ini", the last one also disabling submit). Address **search** (geocoding: type an address, get a pin) is explicitly deferred by the spec's own "Perlu dicek" note (MapTiler geocoding quota/plan unverified) — this task ships the map-pin-only path, which the spec names as the safe fallback; do not add a geocoding call here. Update the `validateCheckout(...)` call site to pass `store` per Task 9's new signature. Update `buildCreateOrderBody(...)` call sites the same way if its signature changed (it did not, per Task 9 — only `validateCheckout` grew a parameter).

- [ ] **Step 3: Update the e2e fixtures**

For every `apps/web/e2e/*.spec.ts` file whose fixture builds a store object consumed as `publicStore`/`storeSearchResult` item (same files touched for `rating` in the rating-toko feature), add `delivery: { enabled: false, radiusKm: null, fee: 0 }` so the zod-validated fixtures stay valid. This mirrors exactly the `rating: { average: null, count: 0 }` sweep already done once.

- [ ] **Step 4: Run the e2e suite**

Run: `pnpm --filter @bakulanku/web build && pnpm --filter @bakulanku/web test:e2e`
Expected: all green

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/buyer/cart-sheet.tsx apps/web/e2e/
git commit -m "feat(web): pembeli pilih ambil atau kirim, tandai lokasi di peta, lihat ongkir sebelum bayar"
```

---

### Task 11: Merchant delivery settings screen

**Files:**
- Modify: `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`

**Interfaces:**
- Consumes: Task 3's `storeProfile.delivery`/`storeProfileBody.delivery`, the file's own existing `ProfileSection` component and dirty-state pattern (same pattern as its existing "Lokasi & Titik Peta" section — follow it, do not invent a new one).

- [ ] **Step 1: Manually verify (no new automated test — this is a thin settings form; covered by Task 5's API tests for the actual validation, and the existing e2e suite's fixture updates from Task 10)**

Run `pnpm dev`, open a pedagang's profile page, turn delivery on without a map point set → see the 409's message surfaced as a form error (not a crash); set a point, turn delivery on, set radius/fee, save, reload, confirm it stuck.

- [ ] **Step 2: Implement in `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`**

Add a "Pengiriman" `ProfileSection`: a toggle for `delivery.enabled`, a number input for `delivery.radiusKm` (km) and one for `delivery.fee` (rupiah, `0` = gratis), shown/enabled only once a map point exists (same dirty-state/Reset/Simpan pattern as the existing sections in this file). Surface the API's `lokasi_toko_belum_diisi` / `bayar_di_muka_belum_diatur` error codes as plain-language inline messages, not a generic error toast.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/merchant/profile/merchant-profile-screen.tsx
git commit -m "feat(web): pengaturan kirim di profil pedagang — radius dan biaya"
```

---

### Task 12: Delivery info on order status screens

**Files:**
- Modify: `apps/web/src/components/buyer/order-status-view.tsx`
- Modify: `apps/web/src/components/merchant/orders/order-detail.tsx`

**Interfaces:**
- Consumes: Task 6/7's `order.delivery` field (same shape on both the buyer and merchant order views, per Task 3's `orderDelivery`).

- [ ] **Step 1: Manually verify (no new automated test — display-only; the data itself is already proven by Task 6/7's API tests)**

Run `pnpm dev`, open a delivery order as both buyer and pedagang, confirm the address/distance/fee show up, and that a pickup order's screens are unchanged (no empty "Kirim" section appearing for `ambil_sendiri`).

- [ ] **Step 2: Implement in both files**

When `order.delivery.method === 'kirim'`, show the address, distance (`order.delivery.distanceKm` km), and fee (`order.delivery.fee`, formatted with the project's existing rupiah formatter); adjust any text that currently assumes pickup (e.g. "siap diambil" wording) to a delivery-appropriate phrase when `order.delivery.method === 'kirim'`. When `'ambil_sendiri'`, render exactly what these files render today — no new empty sections.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/buyer/order-status-view.tsx apps/web/src/components/merchant/orders/order-detail.tsx
git commit -m "feat(web): tampilkan info kirim di layar status pesanan pembeli dan pedagang"
```

---

### Task 13: Full gate, contract docs, handoff

**Files:**
- Modify: `docs/handoff.md`
- Modify: `docs/openapi.json`, `docs/api.md` (generated)

- [ ] **Step 1: Run the full verification gate**

Run: `npx eslint . --max-warnings 0`
Expected: clean

Run: `TEST_DATABASE_URL=postgres://postgres@localhost:5434/postgres TEST_REDIS_URL=redis://localhost:6379 NEXT_PUBLIC_MAPTILER_KEY=dummy npx turbo run typecheck test build --continue --concurrency=3`
Expected: all 17+ tasks pass

- [ ] **Step 2: Regenerate the OpenAPI contract**

Run: `pnpm openapi`
Expected: `docs/openapi.json` and `docs/api.md` change to reflect the new `delivery` fields; no route list changes (no new routes in this feature)

- [ ] **Step 3: Write the `docs/handoff.md` entry**

Follow the exact style of the "Rating toko oleh pembeli" and "Nonaktifkan toko" entries already in that file: what changed, why, migration number, "menunggu persetujuan PO" until it is actually run.

- [ ] **Step 4: Commit**

```bash
git add docs/handoff.md docs/openapi.json docs/api.md
git commit -m "docs: gratis ongkir — kontrak dan catatan handoff"
```
