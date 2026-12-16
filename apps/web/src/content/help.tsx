import { PICKUP_CODE_LENGTH, PICKUP_MAX_ATTEMPTS, TRIAL_DAYS } from '@bakulanku/shared';
import { Faq } from '@/components/info/faq';
import { Fact, Item, List, P } from '@/components/info/prose';
import { SupportChatButton } from '@/components/support/support-contact';
import { PlanPriceSentence } from '@/components/plan-price';
import type { InfoPageContent } from '@/lib/info';

export const helpPage: InfoPageContent = {
  path: '/bantuan',
  title: 'Bantuan',
  description: 'Jawaban singkat untuk pembeli dan pedagang: cara memesan, konfirmasi harga, kode ambil, dan cara mendaftar.',
  updatedAt: '2026-12-15',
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
              <>
                <P>
                  Ada dua cara: bayar saat mengambil pesanan (tunai atau QRIS milik pedagang di lapak), atau bayar di muka lewat QRIS atau transfer ke rekening pedagang, lalu kirim bukti bayarnya di halaman pesanan. Pedagang mengecek uangnya masuk, baru pesanan disiapkan.
                </P>
                <P>
                  Pedagang bisa menaruh QRIS miliknya sendiri di BakulanKu, lalu pembeli memindainya saat pesanan siap. Uang langsung ke pedagang, dan pedagang yang memastikan uangnya masuk.
                </P>
              </>,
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
                Tidak untuk memesan. Untuk melihat riwayat pesanan, masuk dengan kode yang dikirim ke WhatsApp Anda.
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
                <Item>Tekan Daftar Gratis, lalu isi nama, nomor WhatsApp, nama toko, lokasi, dan jenis dagangan.</Item>
                <Item>Masukkan kode yang dikirim ke WhatsApp Anda.</Item>
                <Item>Tunggu pemeriksaan admin, paling lama 1 × 24 jam.</Item>
                <Item>Setelah disetujui, link untuk mulai dikirim lewat WhatsApp: isi 5 produk pertama, cara bayar, lalu bagikan link toko.</Item>
              </List>,
            ],
            [
              'Berapa biayanya?',
              <P key="a">
                Paket Pemula gratis selamanya dan punya semua fitur Pedagang, dibatasi 100 transaksi per bulan (pesanan online dan penjualan Kasir) dan 100 produk.{' '}
                <PlanPriceSentence /> Toko baru mendapat uji coba paket Pedagang {TRIAL_DAYS} hari. Rincian ada di Syarat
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
                Saat pembeli datang, masukkan kode ambil yang ia sebutkan. Bila belum lunas, terima pembayaran tunai atau QRIS milik Anda di lapak, lalu catat di BakulanKu.
                Transaksi otomatis masuk buku kas. Setelah {PICKUP_MAX_ATTEMPTS} kali kode salah, pengambilan dikunci.
              </P>,
            ],
            [
              'Bisakah karyawan ikut memakai?',
              <P key="a">
                Bisa, di paket Pedagang (1 karyawan) dan Juragan (hingga 5). Pemilik menambahkan karyawan di menu Lainnya, bagian Karyawan, dengan
                nomor WhatsApp-nya, lalu mengatur izin tambahan. Karyawan masuk dengan nomor itu. Pembatalan dan koreksi transaksi, rekening, dan
                mengelola karyawan hanya bisa dilakukan pemilik.
              </P>,
            ],
            [
              'Bagaimana dengan rokok?',
              <P key="a">
                Rokok hanya boleh dijual tatap muka lewat Kasir, tidak per batang, dan tidak kepada orang di bawah 21 tahun.
                Rokok tidak tampil di halaman toko dan hanya bisa dijual tatap muka lewat Kasir.
              </P>,
            ],
            [
              'Siapa yang bisa melihat uang toko saya?',
              <P key="a">
                Anda sebagai pemilik. Admin BakulanKu hanya bisa membukanya untuk
                membantu, dengan alasan dan nomor tiket, dan itu tercatat. Koordinator lokasi tidak bisa melihat uang toko.
              </P>,
            ],
            [
              'Apa yang terjadi kalau telat bayar langganan?',
              <P key="a">
                Selama paket masih gratis, tidak ada tagihan. Bila harga sudah ditetapkan, tagihan dibayar lewat transfer dan
                dikonfirmasi oleh pengelola. Bila terlambat, hubungi bantuan. Data Anda tidak dihapus.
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
          <SupportChatButton />
          <P>Kami tidak pernah meminta kode masuk Anda. Jangan berikan kode itu kepada siapa pun.</P>
        </>
      ),
    },
  ],
};
