-- Did the last WhatsApp message about an order reach the gateway? Kept on the order so the merchant can see it and send it again.
-- Only the outcome and the time: never the number or the text (rule 10). The worker writes it, through the function below.
ALTER TABLE pesanan ADD COLUMN pesan_wa_status text, ADD COLUMN pesan_wa_pada timestamptz;
--> statement-breakpoint
ALTER TABLE pesanan ADD CONSTRAINT pesanan_pesan_wa_status CHECK (pesan_wa_status IN ('terkirim', 'gagal'));
--> statement-breakpoint
CREATE FUNCTION catat_pesan_wa_pesanan(p_pesanan uuid, p_terkirim boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE pesanan SET pesan_wa_status = CASE WHEN p_terkirim THEN 'terkirim' ELSE 'gagal' END, pesan_wa_pada = now() WHERE id = p_pesanan
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION catat_pesan_wa_pesanan(uuid, boolean) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION catat_pesan_wa_pesanan(uuid, boolean) TO bakulanku_app;
--> statement-breakpoint
-- The merchant clears the mark when sending the message again; row-level security keeps it to the store's own orders.
GRANT UPDATE (pesan_wa_status, pesan_wa_pada) ON pesanan TO bakulanku_app;
