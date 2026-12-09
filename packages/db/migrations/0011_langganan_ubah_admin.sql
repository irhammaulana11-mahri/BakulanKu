-- W-07d stage 1 (approved by the PO, 9 Dec 2026): a platform admin may change the plan of a store by hand.
-- Four columns only. The store, the creation time, and every other table stay as they were: no insert and no delete on
-- `langganan` (a row is made with the store), and `tagihan` stays read only until stage 3.
GRANT UPDATE (paket, siklus, uji_coba_sampai, periode_berakhir) ON langganan TO bakulanku_app;
--> statement-breakpoint
CREATE POLICY ubah_admin ON langganan FOR UPDATE USING (app_is_admin()) WITH CHECK (app_is_admin());
