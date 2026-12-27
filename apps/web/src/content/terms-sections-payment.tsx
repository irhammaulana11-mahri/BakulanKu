import { PICKUP_CODE_LENGTH, PICKUP_MAX_ATTEMPTS, TRIAL_DAYS } from '@bakulanku/shared';
import { Fact, Item, List, Sub, Terms } from '@/components/info/prose';
import { PlanCards } from '@/content/plans';
import type { InfoPageContent } from '@/lib/info';

/** Payment and pickup code, plans, and the duties of merchants and buyers. */
export const termsPaymentSections: InfoPageContent['sections'] = [
  {
    id: 'pembayaran',
    title: 'Pembayaran dan kode ambil',
    body: (
      <>
        <List>
          <Item>
            Bayar saat ambil: tunai, atau QRIS milik pedagang di lapak. Pedagang yang mencatat pembayarannya di BakulanKu.
          </Item>
          <Item>
            Bayar di muka: Anda membayar lewat QRIS atau transfer ke rekening pedagang, lalu mengirim bukti bayar. Pedagang
            mengecek uangnya, dan pesanan disiapkan setelah pembayaran diterima. BakulanKu tidak menampung uang dan tidak
            memungut biaya admin: pembayaran terjadi langsung antara Anda dan pedagang.
          </Item>
        </List>
        <Sub>Kode ambil</Sub>
        <List>
          <Item>Saat pesanan siap, Anda menerima kode ambil {PICKUP_CODE_LENGTH} angka lewat WhatsApp.</Item>
          <Item>Sebutkan kode itu kepada pedagang saat mengambil pesanan. Jangan bagikan ke orang lain.</Item>
          <Item>Bila kode salah dimasukkan {PICKUP_MAX_ATTEMPTS} kali, pengambilan dikunci untuk melindungi pesanan Anda.</Item>
          <Item>Setelah pesanan selesai, transaksinya otomatis masuk buku kas pedagang.</Item>
        </List>
      </>
    ),
  },
  {
    id: 'paket',
    title: 'Paket dan uji coba untuk pedagang',
    body: (
      <>
        <PlanCards />
        <List>
          <Item>Toko baru yang disetujui mendapat uji coba paket Pedagang selama {TRIAL_DAYS} hari.</Item>
          <Item>
            Selama paket masih gratis, tidak ada tagihan. Bila harga sudah ditetapkan, tagihan dibayar lewat transfer dan
            dikonfirmasi oleh pengelola.
          </Item>
          <Item>Setelah turun paket, produk di atas 100 tetap ada, tetapi tidak bisa menambah produk baru.</Item>
        </List>
        <Terms
          items={[
            ['Pajak', <Fact key="t" name="priceTax" />],
            ['Cara bayar langganan', <Fact key="p" name="subscriptionPayment" />],
            ['Berhenti dan pengembalian biaya', <Fact key="r" name="subscriptionRefund" />],
          ]}
        />
      </>
    ),
  },
  {
    id: 'kewajiban-pedagang',
    title: 'Kewajiban pedagang',
    body: (
      <>
        <List>
          <Item>Mengisi data pendaftaran dengan benar. Pendaftaran diperiksa admin, paling lama 1 × 24 jam.</Item>
          <Item>Menjual barang atau layanan yang sah, dengan harga, berat, dan timbangan yang jujur.</Item>
          <Item>Mengirim total final yang sesuai dengan barang atau layanan yang diserahkan.</Item>
          <Item>Memakai data pembeli hanya untuk melayani pesanan, dan menjaganya sesuai UU PDP.</Item>
          <Item>Mengatur izin karyawan dan bertanggung jawab atas apa yang dilakukan karyawan di tokonya.</Item>
          <Item>Menjaga rekening pencairan tetap benar. Ganti rekening wajib memakai kode ke WhatsApp pemilik.</Item>
          <Item>Memenuhi kewajiban pajak dan izin usahanya sendiri.</Item>
        </List>
        <Sub>Rokok dan produk tembakau</Sub>
        <List>
          <Item>
            Rokok hanya boleh dijual tatap muka lewat Kasir. Rokok tidak tampil di halaman toko dan tidak bisa dipesan
            online, baik lewat link, WhatsApp, maupun aplikasi.
          </Item>
          <Item>Rokok tidak boleh dijual per batang. Satuannya hanya bungkus, slop, atau dus.</Item>
          <Item>Dilarang menjual rokok kepada orang di bawah 21 tahun dan perempuan hamil (PP No. 28 Tahun 2024).</Item>
          <Item>Dilarang mendaftarkan rokok dengan nama atau kategori samaran.</Item>
        </List>
      </>
    ),
  },
  {
    id: 'kewajiban-pembeli',
    title: 'Kewajiban pembeli',
    body: (
      <List>
        <Item>Memakai nama dan nomor WhatsApp Anda sendiri.</Item>
        <Item>Mengambil pesanan, atau membatalkannya bila tidak jadi.</Item>
        <Item>Tidak mengirim pesanan iseng.</Item>
        <Item>Menjaga link pesanan dan kode ambil, tidak membagikannya ke orang lain.</Item>
      </List>
    ),
  },
];
