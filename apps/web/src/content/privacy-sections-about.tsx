import { Fact, Item, List, P, Sub } from '@/components/info/prose';
import type { InfoPageContent } from '@/lib/info';

/** Who we are, which data is collected, why, on what legal basis, and where it is kept. */
export const privacyAboutSections: InfoPageContent['sections'] = [
  {
    id: 'siapa-kami',
    title: 'Siapa kami',
    body: (
      <>
        <P>
          BakulanKu adalah aplikasi untuk lapak dan toko kecil. Pembeli memesan lewat link toko, pedagang mengonfirmasi
          harga, lalu uang masuk dan pengeluaran tercatat otomatis.
        </P>
        <P>BakulanKu dikelola oleh <Fact name="operator" />, beralamat di <Fact name="officeAddress" />.</P>
        <P>
          Data pesanan Anda dipakai bersama oleh BakulanKu dan pedagang tempat Anda belanja. Pembagian perannya:{' '}
          <Fact name="controllerRole" />.
        </P>
      </>
    ),
  },
  {
    id: 'data-yang-dikumpulkan',
    title: 'Data yang kami kumpulkan',
    body: (
      <>
        <Sub>Kalau Anda memesan</Sub>
        <List>
          <Item>Nama dan nomor WhatsApp. Anda bisa memesan tanpa akun; cukup dua data ini.</Item>
          <Item>Isi pesanan: barang atau layanan, jumlah atau berat, harga, total, catatan, waktu ambil, dan apakah barang boleh diganti.</Item>
          <Item>Cara bayar, status pembayaran, kode ambil, dan bukti bayar (foto atau PDF) bila Anda membayar di muka. Berkas bukti hanya bisa dibuka oleh Anda dan pedagang.</Item>
          <Item>
            Bila Anda memilih kirim: alamat pengantaran, titik lokasi yang Anda pilih di peta (koordinat), jarak ke toko,
            dan ongkir. Data ini dipakai untuk menghitung ongkir dan mengantar pesanan, dan dilihat oleh pedagang tempat
            Anda memesan.
          </Item>
          <Item>
            Rating bintang dan ulasan, bila Anda memberinya. Yang tampil di halaman toko hanya nama yang Anda isi saat
            memesan, bintang, dan komentar; nomor WhatsApp Anda tidak ditampilkan. Admin BakulanKu bisa menghapus ulasan
            yang melanggar aturan, dan penghapusan itu tercatat.
          </Item>
          <Item>Riwayat pesanan, bila Anda masuk dengan akun.</Item>
        </List>
        <Sub>Kalau Anda berdagang atau bekerja di toko</Sub>
        <List>
          <Item>Data pendaftaran: nama, nomor WhatsApp, nama toko, lokasi, jenis dagangan, dan kode referral bila ada.</Item>
          <Item>Data toko: nama dan link toko, patokan atau nomor lapak, nomor WhatsApp toko, dan jam buka.</Item>
          <Item>
            Titik lokasi lapak di peta, bila Anda mengisinya, serta pengaturan kirim (jangkauan dan ongkir). Titik ini
            terlihat oleh pembeli di peta &quot;Cari lapak&quot; dan dipakai untuk menghitung jarak kirim.
          </Item>
          <Item>Rekening pencairan: nama bank, nomor rekening, dan nama pemilik rekening.</Item>
          <Item>Catatan usaha: produk, harga, stok, pesanan, uang masuk, dan pengeluaran.</Item>
          <Item>Paket langganan dan masa uji coba toko.</Item>
        </List>
        <Sub>Yang tercatat otomatis</Sub>
        <List>
          <Item>Sesi masuk, supaya Anda tidak perlu memasukkan kode setiap kali membuka aplikasi.</Item>
          <Item>
            Perangkat tempat Anda masuk: tanda pengenal perangkat dalam bentuk acak (hash) dan nama singkat seperti "Chrome di
            Android". Kami tidak menyimpan alamat IP atau keterangan peramban yang lengkap untuk ini.
          </Item>
          <Item>
            Jejak audit: siapa melakukan apa dan kapan, untuk transaksi uang dan aksi penting seperti pembatalan, ganti
            rekening, dan akses admin. Percobaan yang ditolak juga dicatat.
          </Item>
          <Item>
            Alamat IP dan nomor WhatsApp, dipakai sebentar untuk membatasi percobaan yang berlebihan (spam atau menebak
            kode). Untuk batas pesanan per nomor, yang disimpan hanya bentuk acak (hash) nomornya, bukan nomornya.
          </Item>
        </List>
      </>
    ),
  },
  {
    id: 'untuk-apa',
    title: 'Untuk apa data dipakai',
    body: (
      <>
        <List>
          <Item>Meneruskan pesanan Anda ke pedagang, lalu mengabarkan total harga, status, dan kode ambil lewat WhatsApp.</Item>
          <Item>Mengirim kode masuk (OTP) lewat WhatsApp untuk memastikan nomor itu milik Anda.</Item>
          <Item>Membantu pedagang mencatat uang masuk, pengeluaran, dan stok.</Item>
          <Item>Memeriksa pendaftaran pedagang dan mengirim link untuk mulai berjualan.</Item>
          <Item>Mengelola paket dan masa uji coba toko.</Item>
          <Item>Menjaga keamanan: mencegah spam dan penipuan, membatasi percobaan masuk, dan mencatat jejak audit.</Item>
          <Item>Membantu Anda saat menghubungi bantuan.</Item>
        </List>
        <P>
          WhatsApp hanya kami pakai untuk kode masuk dan kabar tentang layanan. Kami tidak menjual data pribadi Anda.
        </P>
      </>
    ),
  },
  {
    id: 'dasar-hukum',
    title: 'Dasar hukum pemakaian data',
    body: (
      <>
        <P>Sesuai UU PDP, kami memakai data Anda atas dasar berikut:</P>
        <List>
          <Item>
            <strong>Menjalankan perjanjian dengan Anda</strong>: memproses pesanan, akun, toko, dan langganan.
          </Item>
          <Item>
            <strong>Kewajiban hukum</strong>: misalnya bila instansi yang berwenang meminta data berdasarkan aturan.
          </Item>
          <Item>
            <strong>Kepentingan yang sah</strong>: menjaga keamanan, mencegah penipuan, dan menyimpan jejak audit.
          </Item>
          <Item>
            <strong>Persetujuan Anda</strong>: untuk pemakaian di luar yang di atas, kami meminta persetujuan Anda lebih
            dulu, dan Anda bisa menarik persetujuan itu kapan saja.
          </Item>
        </List>
      </>
    ),
  },
  {
    id: 'tempat-penyimpanan',
    title: 'Di mana data disimpan',
    body: (
      <>
        <P>
          Data disimpan di server di pusat data di Indonesia. Cadangan dibuat setiap hari
          dan disimpan terpisah.
        </P>
        <P>
          Data tiap toko dipisahkan di database: pedagang hanya bisa melihat data tokonya sendiri, tidak bisa melihat
          data toko lain.
        </P>
      </>
    ),
  },
];
