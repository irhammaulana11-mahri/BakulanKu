-- Blocking a number is a sensitive, owner-only action (API: permission toko.blokir_nomor, rule 4, BE-01, 15 Des 2026). The database
-- policy lagged: it still let any staff member read, add or lift a block (app_staff_scope), a second door the API's own check does not
-- close. Found by an independent review (W-03 tahap 2). Reading the list stays staff's (unchanged, toko.pengaturan at the API).
DROP POLICY buat ON nomor_diblokir;
--> statement-breakpoint
CREATE POLICY buat ON nomor_diblokir FOR INSERT WITH CHECK (app_owner_scope(toko_id) AND dibuat_oleh = app_user_id());
--> statement-breakpoint
DROP POLICY hapus ON nomor_diblokir;
--> statement-breakpoint
CREATE POLICY hapus ON nomor_diblokir FOR DELETE USING (app_owner_scope(toko_id));
