ALTER TABLE "kas" ADD COLUMN "piutang_id" uuid;--> statement-breakpoint
ALTER TABLE "piutang" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_piutang_fk" FOREIGN KEY ("piutang_id","toko_id") REFERENCES "public"."piutang"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kas_sekali_per_piutang" ON "kas" USING btree ("piutang_id") WHERE membalik_id IS NULL;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_idempotensi" UNIQUE("toko_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_bayar_bon_piutang" CHECK (("kas"."sumber" = 'bayar_bon') = ("kas"."piutang_id" IS NOT NULL));