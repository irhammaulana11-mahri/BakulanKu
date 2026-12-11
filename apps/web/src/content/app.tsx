import Link from 'next/link';
import { InDevelopment } from '@/components/info/in-development';
import { Item, List, P } from '@/components/info/prose';
import type { InfoPageContent } from '@/lib/info';

/**
 * "Pasang BakulanKu di Android". Only what works today (CLAUDE.md rule 16): installing the web app from Chrome.
 * The APK stays under "Dalam Pengembangan", without a date, and without a download link until the file exists
 * (docs/ANDROID-APK-PLAN.md, A-34). Never promise offline use here: the app needs a connection.
 */
export const appPage: InfoPageContent = {
  path: '/aplikasi',
  title: 'Pasang Aplikasi',
  description: 'Cara memasang BakulanKu di layar utama HP Android lewat Chrome.',
  updatedAt: '2026-12-11',
  legalDraft: false,
  intro: (
    <p>
      BakulanKu bisa dipasang di layar utama HP Android, sehingga terbuka layar penuh seperti aplikasi biasa. Pemasangannya
      lewat Chrome dan tidak butuh Play Store.
    </p>
  ),
  sections: [
    {
      id: 'lewat-chrome',
      title: 'Pasang lewat Chrome',
      body: (
        <>
          <P>Cara ini tersedia sekarang dan berlaku untuk pedagang maupun pembeli.</P>
          <List ordered>
            <Item>Buka BakulanKu di Chrome, lalu masuk bila Anda pedagang.</Item>
            <Item>Ketuk titik tiga di pojok kanan atas Chrome.</Item>
            <Item>
              Pilih <strong>Tambahkan ke layar utama</strong> (di sebagian HP tertulis <strong>Pasang aplikasi</strong>).
            </Item>
            <Item>
              Ketuk <strong>Pasang</strong>, lalu ketuk <strong>Tambahkan</strong>. Ikon BakulanKu muncul di layar utama.
            </Item>
          </List>
          <P>
            Pedagang bisa membuka Pesanan, Kasir, dan Kas langsung dari ikon: tekan lama ikonnya. Pintasan ini muncul bila
            aplikasi terpasang sebagai aplikasi, bukan sebagai pintasan biasa; tampilannya berbeda-beda menurut merek HP.
          </P>
        </>
      ),
    },
    {
      id: 'butuh-internet',
      title: 'Butuh internet',
      body: (
        <>
          <P>
            BakulanKu butuh internet untuk dipakai. Tanpa sinyal, yang tampil hanya halaman pemberitahuan, dan Anda tidak
            bisa memesan, menerima pesanan, atau mencatat kas. Bila sinyal kembali, buka aplikasinya lagi.
          </P>
          <P>Kalau sering tidak ada sinyal di lapak, catat dulu di buku, lalu masukkan ke BakulanKu saat sinyal ada.</P>
        </>
      ),
    },
    {
      id: 'apk',
      title: 'Aplikasi Android (APK)',
      body: (
        <>
          <P>
            Kami menyiapkan berkas aplikasi (APK) yang bisa diunduh dari situs ini, tanpa Play Store. Berkasnya belum
            tersedia, jadi belum ada tombol unduh.
          </P>
          <div className="mt-4">
            <InDevelopment items={['Aplikasi Android (APK) yang diunduh dari situs BakulanKu']} />
          </div>
        </>
      ),
    },
    {
      id: 'bantuan',
      title: 'Kalau pemasangan gagal',
      body: (
        <>
          <P>Pastikan Chrome sudah versi terbaru dan Anda membuka alamat BakulanKu yang resmi. Bila tetap gagal, hubungi kami lewat WhatsApp.</P>
          <Link href="/bantuan" className="mt-2 inline-flex min-h-12 items-center font-semibold text-primary-strong underline underline-offset-4">
            Buka halaman Bantuan
          </Link>
        </>
      ),
    },
  ],
};
