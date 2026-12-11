ALTER TABLE "pengaturan_wa_toko" DROP CONSTRAINT "pengaturan_wa_toko_penyedia";--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" DROP CONSTRAINT "pengaturan_wa_toko_sesi_wazap";--> statement-breakpoint
ALTER TABLE "gateway_wa" DROP CONSTRAINT "gateway_wa_penyedia";--> statement-breakpoint
ALTER TABLE "gateway_wa" DROP CONSTRAINT "gateway_wa_aktif_lengkap";--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_penyedia" CHECK ("pengaturan_wa_toko"."penyedia" IN ('wazap', 'starsender', 'fonnte', 'watzap'));--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_sesi_wazap" CHECK ("pengaturan_wa_toko"."penyedia" NOT IN ('wazap', 'watzap') OR "pengaturan_wa_toko"."session_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "gateway_wa" ADD CONSTRAINT "gateway_wa_penyedia" CHECK ("gateway_wa"."penyedia" IN ('wazap', 'starsender', 'fonnte', 'watzap', 'cloud_api', 'outbox'));--> statement-breakpoint
ALTER TABLE "gateway_wa" ADD CONSTRAINT "gateway_wa_aktif_lengkap" CHECK (NOT "gateway_wa"."aktif" OR "gateway_wa"."penyedia" = 'outbox'
    OR ("gateway_wa"."penyedia" IN ('wazap', 'watzap') AND "gateway_wa"."alamat" IS NOT NULL AND "gateway_wa"."session_id" IS NOT NULL AND "gateway_wa"."kunci_tersegel" IS NOT NULL)
    OR ("gateway_wa"."penyedia" IN ('starsender', 'fonnte') AND "gateway_wa"."alamat" IS NOT NULL AND "gateway_wa"."kunci_tersegel" IS NOT NULL));