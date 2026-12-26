import { PICKUP_CODE_LENGTH, PICKUP_MAX_ATTEMPTS, TRIAL_DAYS } from '@bakulanku/shared';
import { Fact, Item, List, P, Sub, Terms } from '@/components/info/prose';
import { PlanCards } from '@/content/plans';
import type { InfoPageContent } from '@/lib/info';

// Must match ORDERS_PER_PHONE_PER_HOUR in apps/api/src/order-gate.ts (checked by test/info-content.test.ts).
const ORDERS_PER_PHONE_PER_HOUR = 5;

export const termsPage: InfoPageContent = {
  path: '/syarat-layanan',
  title: 'Syarat Layanan',
  description: 'Aturan memakai BakulanKu untuk pedagang dan pembeli.',
  updatedAt: '2026-12-15',
  numbered: true,
  intro: (
    <p>
      Syarat ini berlaku untuk semua yang memakai BakulanKu: pedagang dan pembeli (juga karyawan toko). Dengan memakai
      BakulanKu, Anda setuju dengan syarat ini dan dengan Kebijakan Privasi.
    </p>
  ),
  sections: [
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
    {
      id: 'larangan',
      title: 'Yang tidak boleh dilakukan',
      body: (
        <List>
          <Item>Mencoba membuka data toko atau pengguna lain.</Item>
          <Item>Mengakali sistem, misalnya menebak kode atau mengirim permintaan berlebihan.</Item>
          <Item>Memakai nomor WhatsApp orang lain tanpa izin.</Item>
          <Item>Menjual barang atau layanan yang dilarang hukum, atau menipu pembeli.</Item>
        </List>
      ),
    },
    {
      id: 'penangguhan',
      title: 'Penangguhan dan penghentian',
      body: (
        <>
          <P>
            BakulanKu bisa menangguhkan atau menonaktifkan akun atau toko yang melanggar syarat ini, misalnya menjual rokok
            secara online, menipu, atau memakai data palsu. Bila memungkinkan, kami memberi tahu alasannya lebih dulu lewat
            WhatsApp. Halaman toko yang nonaktif tidak bisa dibuka pembeli.
          </P>
          <P>
            Anda bisa berhenti memakai BakulanKu kapan saja. Apa yang terjadi pada data Anda dijelaskan di Kebijakan Privasi,
            bagian &quot;Berapa lama data disimpan&quot;.
          </P>
        </>
      ),
    },
    {
      id: 'tanggung-jawab',
      title: 'Batas tanggung jawab',
      body: (
        <List>
          <Item>Mutu, berat, harga, dan ketersediaan barang atau layanan adalah tanggung jawab pedagang.</Item>
          <Item>
            Pesan WhatsApp bisa terlambat atau gagal karena gangguan jaringan atau layanan WhatsApp. Status terbaru selalu ada
            di link pesanan.
          </Item>
          <Item>Catatan kas membantu, tetapi pedagang tetap memeriksa uangnya sendiri.</Item>
          <Item>
            Kerugian yang timbul dari jual beli antara pembeli dan pedagang, seperti mutu, harga, ketersediaan, pengambilan,
            dan pembayaran, menjadi tanggung jawab pembeli dan pedagang. BakulanKu adalah alat bantu, bukan penjual.
          </Item>
          <Item>
            Bila kerugian berasal dari kesalahan sistem BakulanKu sendiri, termasuk kebocoran data pribadi, kami bertanggung
            jawab sesuai hukum yang berlaku. Hak Anda sebagai konsumen dan sebagai pemilik data pribadi tidak dikurangi oleh
            syarat ini.
          </Item>
        </List>
      ),
    },
    {
      id: 'perubahan',
      title: 'Perubahan layanan dan syarat',
      body: (
        <P>
          Fitur bisa bertambah atau berubah. Bila syarat ini berubah, tanggal di atas ikut berubah, dan perubahan penting kami
          beri tahu di aplikasi atau lewat WhatsApp sebelum berlaku.
        </P>
      ),
    },
    {
      id: 'hukum',
      title: 'Hukum yang berlaku dan sengketa',
      body: (
        <>
          <P>Syarat ini tunduk pada hukum Republik Indonesia.</P>
          <P>
            Sengketa antara pembeli dan pedagang <Fact name="disputeVenue" />. Masalah dengan BakulanKu kita selesaikan
            secara musyawarah lewat bantuan.
          </P>
        </>
      ),
    },
    {
      id: 'kontak',
      title: 'Hubungi kami',
      body: (
        <Terms
          items={[
            ['Pengelola', <Fact key="o" name="operator" />],
            ['Alamat', <Fact key="a" name="officeAddress" />],
            ['Email', <Fact key="e" name="contactEmail" />],
            ['WhatsApp', <Fact key="w" name="supportWhatsApp" />],
          ]}
        />
      ),
    },
  ],
};
