import { Fact, Item, List, P, Sub } from '@/components/info/prose';
import type { InfoPageContent } from '@/lib/info';

// Must match ORDERS_PER_PHONE_PER_HOUR in apps/api/src/order-gate.ts (checked by test/info-content.test.ts).
const ORDERS_PER_PHONE_PER_HOUR = 5;

/** What BakulanKu is, who sells, accounts and how an order works. */
export const termsServiceSections: InfoPageContent['sections'] = [
  {
    id: 'tentang',
    title: 'Tentang BakulanKu',
    body: (
      <>
        <P>BakulanKu dikelola oleh <Fact name="operator" />.</P>
        <P>
          BakulanKu adalah alat bantu untuk lapak dan toko kecil: link toko, pesanan, konfirmasi harga, kode ambil,
          catatan kas dan pengeluaran, serta stok. Sebagian fitur masih dibangun dan akan tersedia bertahap.
        </P>
      </>
    ),
  },
  {
    id: 'bukan-penjual',
    title: 'BakulanKu bukan penjual',
    body: (
      <List>
        <Item>BakulanKu bukan penjual. Kami tidak memiliki, menyimpan, atau menyerahkan barang atau layanan.</Item>
        <Item>Jual beli terjadi antara pembeli dan pedagang.</Item>
        <Item>Pedagang yang menentukan harga final, berat, ketersediaan, dan mutu barang atau layanan.</Item>
        <Item>BakulanKu tidak menampung uang pembayaran.</Item>
        <Item>Pesanan diambil sendiri di lapak. BakulanKu tidak menyediakan layanan antar.</Item>
      </List>
    ),
  },
  {
    id: 'akun',
    title: 'Akun dan kode masuk',
    body: (
      <List>
        <Item>
          Pembeli bisa memesan tanpa akun, cukup dengan nama dan nomor WhatsApp. Pesanan bisa diikuti lewat link rahasia
          yang Anda terima setelah memesan.
        </Item>
        <Item>Untuk melihat riwayat pesanan, Anda masuk dengan kode yang dikirim ke WhatsApp.</Item>
        <Item>Jangan berikan kode masuk kepada siapa pun, termasuk yang mengaku dari BakulanKu.</Item>
        <Item>Anda bertanggung jawab menjaga HP dan nomor WhatsApp Anda. Bila nomor hilang atau berpindah tangan, segera hubungi kami.</Item>
        <Item>Satu orang bisa menjadi pemilik di tokonya sendiri dan pembeli di toko lain.</Item>
      </List>
    ),
  },
  {
    id: 'pesanan',
    title: 'Pesanan dan konfirmasi harga',
    body: (
      <>
        <List>
          <Item>Harga di halaman toko adalah perkiraan. Harga barang timbang bisa berubah setiap hari.</Item>
          <Item>
            Pedagang memeriksa stok dan menimbang, lalu mengirim total final. Subtotal barang timbang dibulatkan ke Rp100
            terdekat.
          </Item>
          <Item>
            Pesanan yang semua barangnya kemasan berharga tetap, dan stoknya cukup, bisa langsung diterima pedagang. Totalnya
            memakai harga saat Anda memesan.
          </Item>
          <Item>Barang yang habis ditandai habis dan tidak ditagih.</Item>
          <Item>
            Barang pengganti hanya ditawarkan bila Anda mengizinkan &quot;boleh diganti&quot;, dan baru dipakai setelah
            Anda setujui.
          </Item>
          <Item>
            Bayar saat ambil: setelah total final dikirim, pesanan lanjut disiapkan. Anda masih bisa membatalkan sampai
            pesanan mulai disiapkan.
          </Item>
        </List>
        <Sub>Pembatalan</Sub>
        <List>
          <Item>Pembeli bisa membatalkan sebelum pesanan disiapkan.</Item>
          <Item>Pemilik toko bisa membatalkan dengan menyebutkan alasan.</Item>
          <Item>Sistem membatalkan pesanan bila semua barangnya habis atau ditolak.</Item>
        </List>
        <Sub>Batas pesanan</Sub>
        <List>
          <Item>Satu nomor WhatsApp bisa mengirim paling banyak {ORDERS_PER_PHONE_PER_HOUR} pesanan per jam, untuk mencegah pesanan iseng.</Item>
          <Item>
            Toko di paket Pemula punya semua fitur Pedagang dan menerima hingga 100 transaksi per bulan: pesanan online dan penjualan
            Kasir dihitung bersama. Setelah itu, pesanan online baru ditolak dengan pesan untuk menghubungi pedagang lewat
            WhatsApp, dan penjualan Kasir baru ditolak sampai bulan berikutnya atau sampai paket dinaikkan.
          </Item>
        </List>
      </>
    ),
  },
];
