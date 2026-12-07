import { PICKUP_CODE_LENGTH, PICKUP_MAX_ATTEMPTS, TRIAL_DAYS } from '@bakulanku/shared';
import { ChevronDown, MessageCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Fact, Item, List, P } from '@/components/info/prose';
import { Button } from '@/components/ui/button';
import { FACTS } from '@/content/facts';
import { whatsAppUrl, type InfoPageContent } from '@/lib/info';

/** Questions stay scannable; the answer opens with a tap. Native <details>, so it works without JavaScript. */
function Faq({ items }: { items: [question: string, answer: ReactNode][] }) {
  return (
    <div className="mt-4 divide-y rounded-lg border bg-card">
      {items.map(([question, answer]) => (
        <details key={question} className="group px-4">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-bold leading-snug [&::-webkit-details-marker]:hidden">
            {question}
            <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="pb-4 [&>*:first-child]:mt-0">{answer}</div>
        </details>
      ))}
    </div>
  );
}

function ContactSupport() {
  const url = whatsAppUrl(FACTS.supportWhatsApp.value);
  return url ? (
    <Button asChild size="lg" className="mt-4 w-full">
      <a href={url} target="_blank" rel="noopener noreferrer">
        <MessageCircle aria-hidden />
        Chat bantuan di WhatsApp
      </a>
    </Button>
  ) : (
    <P>WhatsApp bantuan: <Fact name="supportWhatsApp" /></P>
  );
}

export const helpPage: InfoPageContent = {
  path: '/bantuan',
  title: 'Bantuan',
  description: 'Jawaban singkat untuk pembeli dan pedagang: cara memesan, konfirmasi harga, kode ambil, dan cara mendaftar.',
  updatedAt: '2026-12-07',
  intro: <p>Jawaban singkat untuk pertanyaan yang paling sering. Belum ketemu jawabannya? Hubungi kami lewat WhatsApp.</p>,
  sections: [
    {
      id: 'pembeli',
      title: 'Untuk pembeli',
      body: (
        <Faq
          items={[
            [
              'Bagaimana cara memesan?',
              <P key="a">
                Buka link toko yang dibagikan pedagang, biasanya lewat WhatsApp. Pilih barang dan jumlahnya, isi nama dan nomor
                WhatsApp, lalu kirim pesanan. Tidak perlu membuat akun.
              </P>,
            ],
            [
              'Kenapa total harga bisa berubah?',
              <P key="a">
                Harga sayur, daging, dan barang timbang lain berubah setiap hari, dan beratnya baru pasti setelah ditimbang.
                Pedagang melakukan konfirmasi harga: menimbang, lalu mengirim total final ke WhatsApp Anda. Barang kemasan
                memakai harga saat Anda memesan.
              </P>,
            ],
            [
              'Bagaimana kalau barangnya habis?',
              <P key="a">
                Barang yang habis tidak ditagih. Bila Anda mencentang &quot;boleh diganti&quot;, pedagang bisa menawarkan
                barang pengganti, misalnya merek lain. Pengganti baru dipakai setelah Anda setujui di halaman pesanan.
              </P>,
            ],
            [
              'Bagaimana cara membayar?',
              <P key="a">
                Bayar saat mengambil pesanan, tunai atau QRIS di lapak. Bila toko menyediakan, Anda juga bisa bayar QRIS di muka.
              </P>,
            ],
            [
              'Apa itu kode ambil?',
              <P key="a">
                Saat pesanan siap, Anda menerima kode ambil {PICKUP_CODE_LENGTH} angka lewat WhatsApp. Sebutkan kode itu kepada
                pedagang saat mengambil pesanan. Jangan bagikan ke orang lain.
              </P>,
            ],
            [
              'Di mana melihat status pesanan?',
              <P key="a">
                Buka link pesanan yang Anda dapat setelah memesan. Link itu rahasia: siapa pun yang memegangnya bisa melihat
                pesanan Anda.
              </P>,
            ],
            [
              'Bisakah saya membatalkan pesanan?',
              <P key="a">
                Bisa, dari link pesanan, selama pesanan belum mulai disiapkan. Setelah itu, hubungi pedagangnya langsung.
              </P>,
            ],
            [
              'Kenapa rokok tidak ada di halaman toko?',
              <P key="a">Sesuai aturan, rokok hanya dijual tatap muka. Silakan beli langsung di lapak.</P>,
            ],
            [
              'Apakah saya perlu masuk (login)?',
              <P key="a">
                Tidak untuk memesan. Untuk melihat riwayat pesanan dan bon, masuk dengan kode yang dikirim ke WhatsApp Anda.
              </P>,
            ],
          ]}
        />
      ),
    },
    {
      id: 'pedagang',
      title: 'Untuk pedagang',
      body: (
        <Faq
          items={[
            [
              'Bagaimana cara mendaftar?',
              <List key="a" ordered>
                <Item>Tekan Daftar Gratis, lalu isi nama, nomor WhatsApp, nama toko, pasar, dan jenis dagangan.</Item>
                <Item>Masukkan kode yang dikirim ke WhatsApp Anda.</Item>
                <Item>Tunggu pemeriksaan admin, paling lama 1 × 24 jam.</Item>
                <Item>Setelah disetujui, link untuk mulai dikirim lewat WhatsApp: isi 5 produk pertama, cara bayar, lalu bagikan link toko.</Item>
              </List>,
            ],
            [
              'Berapa biayanya?',
              <P key="a">
                Paket Pemula gratis selamanya, hingga 100 pesanan per bulan. Paket Pedagang Rp29.000 per bulan dan Juragan
                Rp59.000 per bulan. Toko baru mendapat uji coba paket Pedagang {TRIAL_DAYS} hari. Rincian ada di Syarat
                Layanan, bagian Paket.
              </P>,
            ],
            [
              'Bagaimana cara konfirmasi harga?',
              <P key="a">
                Untuk pesanan berisi barang timbang, sesuaikan beratnya, tandai barang yang habis, atau tawarkan pengganti, lalu
                kirim total final. Pesanan yang semuanya barang kemasan dengan stok cukup cukup ditekan Terima.
              </P>,
            ],
            [
              'Apa itu terima otomatis?',
              <P key="a">
                Pengaturan untuk menerima pesanan barang kemasan tanpa menekan Terima, bila stoknya cukup. Bawaannya mati;
                nyalakan di pengaturan toko bila Anda mau.
              </P>,
            ],
            [
              'Bagaimana menyelesaikan pesanan?',
              <P key="a">
                Saat pembeli datang, masukkan kode ambil yang ia sebutkan. Bila belum lunas, terima pembayaran tunai atau QRIS.
                Transaksi otomatis masuk buku kas. Setelah {PICKUP_MAX_ATTEMPTS} kali kode salah, pengambilan dikunci.
              </P>,
            ],
            [
              'Bisakah karyawan ikut memakai?',
              <P key="a">
                Bisa. Paket Pedagang untuk pemilik + 1 karyawan, Juragan hingga 5 karyawan. Pemilik mengatur izin tiap
                karyawan. Laporan, pembatalan, dan ganti rekening hanya bisa dilakukan pemilik.
              </P>,
            ],
            [
              'Bagaimana dengan rokok?',
              <P key="a">
                Rokok hanya boleh dijual tatap muka lewat Kasir, tidak per batang, dan tidak kepada orang di bawah 21 tahun.
                Rokok tidak tampil di halaman toko. Selama fitur Kasir belum tersedia, rokok belum bisa dijual lewat BakulanKu.
              </P>,
            ],
            [
              'Siapa yang bisa melihat uang toko saya?',
              <P key="a">
                Anda sebagai pemilik, dan karyawan sesuai izin yang Anda beri. Admin BakulanKu hanya bisa membukanya untuk
                membantu, dengan alasan dan nomor tiket, dan itu tercatat. Koordinator pasar tidak bisa melihat uang toko.
              </P>,
            ],
            [
              'Apa yang terjadi kalau telat bayar langganan?',
              <P key="a">
                Kami mengingatkan lewat WhatsApp pada hari ke-1 dan ke-5. Pada hari ke-10, toko turun ke paket Pemula. Data
                Anda tidak dihapus.
              </P>,
            ],
          ]}
        />
      ),
    },
    {
      id: 'hubungi',
      title: 'Hubungi bantuan',
      body: (
        <>
          <P>
            Tanya apa saja tentang BakulanKu, atau daftar lewat WhatsApp bila tidak nyaman mengisi formulir. Jam layanan:{' '}
            <Fact name="supportHours" />. Paket Juragan mendapat bantuan prioritas.
          </P>
          <ContactSupport />
          <P>Kami tidak pernah meminta kode masuk Anda. Jangan berikan kode itu kepada siapa pun.</P>
        </>
      ),
    },
  ],
};
