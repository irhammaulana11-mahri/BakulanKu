CREATE TYPE "public"."kategori_audit" AS ENUM('akun', 'keuangan', 'akses_support', 'tagihan', 'pengaturan');--> statement-breakpoint
CREATE TYPE "public"."hasil_audit" AS ENUM('berhasil', 'ditolak');--> statement-breakpoint
CREATE TYPE "public"."siklus_tagihan" AS ENUM('bulanan', 'tahunan');--> statement-breakpoint
CREATE TYPE "public"."arah_kas" AS ENUM('masuk', 'keluar');--> statement-breakpoint
CREATE TYPE "public"."sumber_kas" AS ENUM('pesanan', 'kasir', 'pengeluaran', 'bayar_bon', 'koreksi');--> statement-breakpoint
CREATE TYPE "public"."kategori_pengeluaran" AS ENUM('kulakan', 'transport', 'retribusi', 'sewa_lapak', 'lainnya');--> statement-breakpoint
CREATE TYPE "public"."jenis_dagangan" AS ENUM('sayur_buah', 'daging_ikan', 'sembako', 'bumbu_rempah', 'lainnya');--> statement-breakpoint
CREATE TYPE "public"."status_tagihan" AS ENUM('belum_dibayar', 'lunas', 'batal');--> statement-breakpoint
CREATE TYPE "public"."pelaku_pesanan" AS ENUM('pembeli', 'pedagang', 'sistem');--> statement-breakpoint
CREATE TYPE "public"."status_item" AS ENUM('tersedia', 'habis', 'diganti');--> statement-breakpoint
CREATE TYPE "public"."sumber_pesanan" AS ENUM('web', 'whatsapp', 'aplikasi', 'kasir');--> statement-breakpoint
CREATE TYPE "public"."status_pesanan" AS ENUM('baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil', 'disiapkan', 'siap_diambil', 'selesai', 'dibatalkan');--> statement-breakpoint
CREATE TYPE "public"."kanal_bayar" AS ENUM('tunai', 'qris_di_lapak', 'qris_online');--> statement-breakpoint
CREATE TYPE "public"."metode_bayar" AS ENUM('bayar_saat_ambil', 'qris');--> statement-breakpoint
CREATE TYPE "public"."status_bayar" AS ENUM('menunggu', 'lunas', 'gagal', 'kedaluwarsa');--> statement-breakpoint
CREATE TYPE "public"."paket" AS ENUM('pemula', 'pedagang', 'juragan');--> statement-breakpoint
CREATE TYPE "public"."jenis_piutang" AS ENUM('utang', 'bayar');--> statement-breakpoint
CREATE TYPE "public"."status_pendaftaran" AS ENUM('menunggu_otp', 'menunggu_verifikasi', 'disetujui', 'ditolak');--> statement-breakpoint
CREATE TYPE "public"."peran_toko" AS ENUM('pemilik', 'karyawan', 'pembeli');--> statement-breakpoint
CREATE TYPE "public"."status_toko" AS ENUM('aktif', 'nonaktif');--> statement-breakpoint
CREATE TYPE "public"."satuan" AS ENUM('kg', 'ikat', 'butir', 'buah', 'pak');--> statement-breakpoint
CREATE SEQUENCE "public"."pesanan_nomor_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"waktu" timestamp with time zone DEFAULT now() NOT NULL,
	"pelaku_user_id" uuid,
	"peran_pelaku" text NOT NULL,
	"aksi" text NOT NULL,
	"kategori" "kategori_audit" NOT NULL,
	"hasil" "hasil_audit" DEFAULT 'berhasil' NOT NULL,
	"toko_id" uuid,
	"objek_tipe" text,
	"objek_id" text,
	"alasan" text,
	"nomor_tiket" text,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "kas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"arah" "arah_kas" NOT NULL,
	"jumlah" bigint NOT NULL,
	"sumber" "sumber_kas" NOT NULL,
	"kanal" "kanal_bayar",
	"pesanan_id" uuid,
	"pengeluaran_id" uuid,
	"membalik_id" uuid,
	"keterangan" text,
	"tanggal" date NOT NULL,
	"dicatat_oleh" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kas_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "kas_dibalik_sekali" UNIQUE("membalik_id"),
	CONSTRAINT "kas_positif" CHECK ("kas"."jumlah" > 0),
	CONSTRAINT "kas_koreksi" CHECK (("kas"."sumber" = 'koreksi') = ("kas"."membalik_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "harga_harian" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"tanggal" date NOT NULL,
	"harga" bigint NOT NULL,
	"dibuat_oleh" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "harga_per_hari" UNIQUE("produk_id","tanggal"),
	CONSTRAINT "harga_positif" CHECK ("harga_harian"."harga" > 0)
);
--> statement-breakpoint
CREATE TABLE "pengeluaran" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"kategori" "kategori_pengeluaran" NOT NULL,
	"jumlah" bigint NOT NULL,
	"catatan" text,
	"foto_nota" text,
	"tanggal" date NOT NULL,
	"dicatat_oleh" uuid NOT NULL,
	"idempotency_key" text,
	"dibatalkan_pada" timestamp with time zone,
	"dibatalkan_oleh" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengeluaran_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "pengeluaran_idempotensi" UNIQUE("toko_id","idempotency_key"),
	CONSTRAINT "pengeluaran_positif" CHECK ("pengeluaran"."jumlah" > 0)
);
--> statement-breakpoint
CREATE TABLE "tagihan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"paket" "paket" NOT NULL,
	"jumlah" bigint NOT NULL,
	"status" "status_tagihan" DEFAULT 'belum_dibayar' NOT NULL,
	"periode_mulai" date NOT NULL,
	"periode_selesai" date NOT NULL,
	"jatuh_tempo" date NOT NULL,
	"dibayar_pada" timestamp with time zone,
	"referensi_penyedia" text,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tagihan_referensi_penyedia_unique" UNIQUE("referensi_penyedia"),
	CONSTRAINT "tagihan_per_periode" UNIQUE("toko_id","periode_mulai"),
	CONSTRAINT "tagihan_positif" CHECK ("tagihan"."jumlah" > 0)
);
--> statement-breakpoint
CREATE TABLE "pasar" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nama" text NOT NULL,
	"kota" text NOT NULL,
	"koordinator_user_id" uuid,
	"kode_referral" text,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pasar_kode_referral_unique" UNIQUE("kode_referral")
);
--> statement-breakpoint
CREATE TABLE "anggota_toko" (
	"user_id" uuid NOT NULL,
	"toko_id" uuid NOT NULL,
	"peran" "peran_toko" NOT NULL,
	"izin" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anggota_toko_toko_id_user_id_pk" PRIMARY KEY("toko_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "pendaftaran_pedagang" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nama" text NOT NULL,
	"no_wa" text NOT NULL,
	"nama_toko" text NOT NULL,
	"pasar_id" uuid NOT NULL,
	"jenis_dagangan" "jenis_dagangan" NOT NULL,
	"kode_referral" text,
	"status" "status_pendaftaran" DEFAULT 'menunggu_otp' NOT NULL,
	"otp_terverifikasi_pada" timestamp with time zone,
	"diproses_oleh" uuid,
	"diproses_pada" timestamp with time zone,
	"alasan_ditolak" text,
	"toko_id" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "item_pesanan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pesanan_id" uuid NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid,
	"nama_produk" text NOT NULL,
	"satuan" "satuan" NOT NULL,
	"jumlah_diminta" numeric(10, 3) NOT NULL,
	"jumlah_final" numeric(10, 3),
	"harga_satuan" bigint NOT NULL,
	"subtotal_perkiraan" bigint NOT NULL,
	"subtotal_final" bigint,
	"status" "status_item" DEFAULT 'tersedia' NOT NULL,
	CONSTRAINT "item_jumlah_positif" CHECK ("item_pesanan"."jumlah_diminta" > 0 AND ("item_pesanan"."jumlah_final" IS NULL OR "item_pesanan"."jumlah_final" >= 0))
);
--> statement-breakpoint
CREATE TABLE "riwayat_pesanan" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "riwayat_pesanan_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"pesanan_id" uuid NOT NULL,
	"toko_id" uuid NOT NULL,
	"status" "status_pesanan" NOT NULL,
	"diubah_oleh" uuid,
	"waktu" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pesanan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"nomor" bigint DEFAULT nextval('pesanan_nomor_seq') NOT NULL,
	"pembeli_user_id" uuid,
	"nama_pembeli" text NOT NULL,
	"no_wa_pembeli" text NOT NULL,
	"sumber" "sumber_pesanan" NOT NULL,
	"status" "status_pesanan" DEFAULT 'baru' NOT NULL,
	"metode_bayar" "metode_bayar" DEFAULT 'bayar_saat_ambil' NOT NULL,
	"waktu_ambil" timestamp with time zone,
	"catatan" text,
	"total_perkiraan" bigint NOT NULL,
	"total_final" bigint,
	"kode_ambil" text,
	"percobaan_kode" integer DEFAULT 0 NOT NULL,
	"token_lacak_hash" text NOT NULL,
	"idempotency_key" text,
	"alasan_batal" text,
	"dibatalkan_oleh" "pelaku_pesanan",
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diperbarui_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"selesai_pada" timestamp with time zone,
	CONSTRAINT "pesanan_token_lacak_hash_unique" UNIQUE("token_lacak_hash"),
	CONSTRAINT "pesanan_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "pesanan_nomor" UNIQUE("nomor"),
	CONSTRAINT "pesanan_idempotensi" UNIQUE("toko_id","idempotency_key"),
	CONSTRAINT "kode_ambil_4_angka" CHECK ("pesanan"."kode_ambil" ~ '^[0-9]{4}$'),
	CONSTRAINT "total_tidak_negatif" CHECK ("pesanan"."total_perkiraan" >= 0 AND ("pesanan"."total_final" IS NULL OR "pesanan"."total_final" >= 0)),
	CONSTRAINT "total_final_wajib" CHECK ("pesanan"."status" IN ('baru', 'dibatalkan') OR "pesanan"."total_final" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "pembayaran" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pesanan_id" uuid NOT NULL,
	"kanal" "kanal_bayar" NOT NULL,
	"status" "status_bayar" DEFAULT 'menunggu' NOT NULL,
	"jumlah" bigint NOT NULL,
	"penyedia" text,
	"referensi_penyedia" text,
	"dibayar_pada" timestamp with time zone,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bayar_referensi" UNIQUE("penyedia","referensi_penyedia"),
	CONSTRAINT "bayar_positif" CHECK ("pembayaran"."jumlah" > 0)
);
--> statement-breakpoint
CREATE TABLE "produk" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"nama" text NOT NULL,
	"kategori" text NOT NULL,
	"satuan" "satuan" NOT NULL,
	"aktif" boolean DEFAULT true NOT NULL,
	"stok_tersedia" boolean DEFAULT true NOT NULL,
	"urutan" integer DEFAULT 0 NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "produk_id_toko" UNIQUE("id","toko_id")
);
--> statement-breakpoint
CREATE TABLE "piutang" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pelanggan_user_id" uuid,
	"nama_pelanggan" text NOT NULL,
	"no_wa" text NOT NULL,
	"jenis" "jenis_piutang" NOT NULL,
	"jumlah" bigint NOT NULL,
	"pesanan_id" uuid,
	"membalik_id" uuid,
	"catatan" text,
	"dicatat_oleh" uuid NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "piutang_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "piutang_dibalik_sekali" UNIQUE("membalik_id"),
	CONSTRAINT "piutang_positif" CHECK ("piutang"."jumlah" > 0)
);
--> statement-breakpoint
CREATE TABLE "sesi" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"kedaluwarsa_pada" timestamp with time zone NOT NULL,
	"dicabut_pada" timestamp with time zone,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sesi_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "rekening_toko" (
	"toko_id" uuid PRIMARY KEY NOT NULL,
	"bank" text NOT NULL,
	"nomor_rekening" text NOT NULL,
	"nama_pemilik" text NOT NULL,
	"akun_gateway_id" text,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "toko" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"nama" text NOT NULL,
	"pasar_id" uuid,
	"los" text,
	"jenis_dagangan" "jenis_dagangan" NOT NULL,
	"status" "status_toko" DEFAULT 'aktif' NOT NULL,
	"no_wa" text NOT NULL,
	"terima_pesanan_online" boolean DEFAULT true NOT NULL,
	"jam_buka" jsonb,
	"zona_waktu" text DEFAULT 'Asia/Jakarta' NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "toko_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "langganan" (
	"toko_id" uuid PRIMARY KEY NOT NULL,
	"paket" "paket" DEFAULT 'pemula' NOT NULL,
	"siklus" "siklus_tagihan" DEFAULT 'bulanan' NOT NULL,
	"uji_coba_sampai" timestamp with time zone,
	"periode_berakhir" timestamp with time zone,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "akses_support" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" uuid NOT NULL,
	"toko_id" uuid NOT NULL,
	"nomor_tiket" text NOT NULL,
	"alasan" text NOT NULL,
	"kedaluwarsa_pada" timestamp with time zone NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "akses_alasan_diisi" CHECK (length(trim("akses_support"."nomor_tiket")) > 0 AND length(trim("akses_support"."alasan")) >= 5),
	CONSTRAINT "akses_maks_8_jam" CHECK ("akses_support"."kedaluwarsa_pada" <= "akses_support"."dibuat_pada" + interval '8 hours')
);
--> statement-breakpoint
CREATE TABLE "pengguna" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nama" text NOT NULL,
	"no_wa" text NOT NULL,
	"admin_platform" boolean DEFAULT false NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengguna_no_wa_unique" UNIQUE("no_wa")
);
--> statement-breakpoint
CREATE TABLE "webhook_event" (
	"penyedia" text NOT NULL,
	"event_id" text NOT NULL,
	"diterima_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_event_penyedia_event_id_pk" PRIMARY KEY("penyedia","event_id")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_pelaku_user_id_pengguna_id_fk" FOREIGN KEY ("pelaku_user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_pesanan_fk" FOREIGN KEY ("pesanan_id","toko_id") REFERENCES "public"."pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_pengeluaran_fk" FOREIGN KEY ("pengeluaran_id","toko_id") REFERENCES "public"."pengeluaran"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kas" ADD CONSTRAINT "kas_balik_fk" FOREIGN KEY ("membalik_id","toko_id") REFERENCES "public"."kas"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harga_harian" ADD CONSTRAINT "harga_harian_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harga_harian" ADD CONSTRAINT "harga_harian_dibuat_oleh_pengguna_id_fk" FOREIGN KEY ("dibuat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harga_harian" ADD CONSTRAINT "harga_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengeluaran" ADD CONSTRAINT "pengeluaran_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengeluaran" ADD CONSTRAINT "pengeluaran_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengeluaran" ADD CONSTRAINT "pengeluaran_dibatalkan_oleh_pengguna_id_fk" FOREIGN KEY ("dibatalkan_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tagihan" ADD CONSTRAINT "tagihan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pasar" ADD CONSTRAINT "pasar_koordinator_user_id_pengguna_id_fk" FOREIGN KEY ("koordinator_user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anggota_toko" ADD CONSTRAINT "anggota_toko_user_id_pengguna_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anggota_toko" ADD CONSTRAINT "anggota_toko_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pendaftaran_pedagang" ADD CONSTRAINT "pendaftaran_pedagang_pasar_id_pasar_id_fk" FOREIGN KEY ("pasar_id") REFERENCES "public"."pasar"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pendaftaran_pedagang" ADD CONSTRAINT "pendaftaran_pedagang_diproses_oleh_pengguna_id_fk" FOREIGN KEY ("diproses_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pendaftaran_pedagang" ADD CONSTRAINT "pendaftaran_pedagang_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_pesanan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_pesanan_fk" FOREIGN KEY ("pesanan_id","toko_id") REFERENCES "public"."pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "riwayat_pesanan" ADD CONSTRAINT "riwayat_pesanan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "riwayat_pesanan" ADD CONSTRAINT "riwayat_pesanan_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "riwayat_pesanan" ADD CONSTRAINT "riwayat_pesanan_fk" FOREIGN KEY ("pesanan_id","toko_id") REFERENCES "public"."pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pesanan" ADD CONSTRAINT "pesanan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pesanan" ADD CONSTRAINT "pesanan_pembeli_user_id_pengguna_id_fk" FOREIGN KEY ("pembeli_user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pembayaran" ADD CONSTRAINT "pembayaran_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pembayaran" ADD CONSTRAINT "bayar_pesanan_fk" FOREIGN KEY ("pesanan_id","toko_id") REFERENCES "public"."pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "produk_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_pelanggan_user_id_pengguna_id_fk" FOREIGN KEY ("pelanggan_user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_pesanan_fk" FOREIGN KEY ("pesanan_id","toko_id") REFERENCES "public"."pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_balik_fk" FOREIGN KEY ("membalik_id","toko_id") REFERENCES "public"."piutang"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesi" ADD CONSTRAINT "sesi_user_id_pengguna_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rekening_toko" ADD CONSTRAINT "rekening_toko_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "toko" ADD CONSTRAINT "toko_pasar_id_pasar_id_fk" FOREIGN KEY ("pasar_id") REFERENCES "public"."pasar"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "langganan" ADD CONSTRAINT "langganan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "akses_support" ADD CONSTRAINT "akses_support_admin_user_id_pengguna_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "akses_support" ADD CONSTRAINT "akses_support_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_toko_idx" ON "audit_log" USING btree ("toko_id","waktu");--> statement-breakpoint
CREATE UNIQUE INDEX "kas_sekali_per_pesanan" ON "kas" USING btree ("pesanan_id") WHERE membalik_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "kas_sekali_per_pengeluaran" ON "kas" USING btree ("pengeluaran_id") WHERE membalik_id IS NULL;--> statement-breakpoint
CREATE INDEX "kas_tanggal_idx" ON "kas" USING btree ("toko_id","tanggal");--> statement-breakpoint
CREATE INDEX "pengeluaran_tanggal_idx" ON "pengeluaran" USING btree ("toko_id","tanggal");--> statement-breakpoint
CREATE INDEX "anggota_user_idx" ON "anggota_toko" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pendaftaran_aktif_per_nomor" ON "pendaftaran_pedagang" USING btree ("no_wa") WHERE status = 'menunggu_verifikasi';--> statement-breakpoint
CREATE INDEX "item_pesanan_idx" ON "item_pesanan" USING btree ("pesanan_id");--> statement-breakpoint
CREATE INDEX "riwayat_pesanan_idx" ON "riwayat_pesanan" USING btree ("pesanan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pesanan_kode_aktif" ON "pesanan" USING btree ("toko_id","kode_ambil") WHERE status = 'siap_diambil';--> statement-breakpoint
CREATE INDEX "pesanan_papan_idx" ON "pesanan" USING btree ("toko_id","status","dibuat_pada");--> statement-breakpoint
CREATE INDEX "pesanan_pembeli_idx" ON "pesanan" USING btree ("pembeli_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bayar_lunas_sekali" ON "pembayaran" USING btree ("pesanan_id") WHERE status = 'lunas';--> statement-breakpoint
CREATE INDEX "produk_toko_idx" ON "produk" USING btree ("toko_id");--> statement-breakpoint
CREATE INDEX "piutang_pelanggan_idx" ON "piutang" USING btree ("toko_id","no_wa");--> statement-breakpoint
CREATE INDEX "sesi_user_idx" ON "sesi" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "toko_pasar_idx" ON "toko" USING btree ("pasar_id");