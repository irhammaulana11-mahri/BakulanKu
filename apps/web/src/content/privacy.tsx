import { NOTIFICATION_JOB_OPTIONS, OTP_TTL_SECONDS, SESSION_RULES } from '@bakulanku/shared';
import { Fact, Item, List, P, Sub, Terms } from '@/components/info/prose';
import { SupportPhone } from '@/components/support/support-contact';
import type { InfoPageContent } from '@/lib/info';

// Session lengths come from the same table the API enforces (`SESSION_RULES`), so the text cannot drift from it.
const duration = (hours: number) => (hours % 24 === 0 ? `${hours / 24} hari` : `${hours} jam`);
const sessionText = (policy: keyof typeof SESSION_RULES) => {
  const { idleMinutes, maxHours } = SESSION_RULES[policy];
  return idleMinutes === null
    ? `${duration(maxHours)}, atau sampai Anda keluar.`
    : `${duration(maxHours)}, dan berakhir lebih cepat bila ${idleMinutes} menit tidak ada aktivitas.`;
};
const OTP_MINUTES = OTP_TTL_SECONDS / 60;
const FAILED_MESSAGE_MINUTES = NOTIFICATION_JOB_OPTIONS.removeOnFail.age / 60;

export const privacyPage: InfoPageContent = {
  path: '/kebijakan-privasi',
  title: 'Kebijakan Privasi',
  description: 'Data apa yang dikumpulkan BakulanKu, untuk apa, di mana disimpan, dan apa hak Anda.',
  updatedAt: '2026-12-16',
  numbered: true,
  intro: (
    <p>
      Halaman ini menjelaskan data pribadi apa yang dikumpulkan BakulanKu, untuk apa, di mana disimpan, dan apa hak Anda.
      Kami menyusunnya mengikuti Undang-Undang Pelindungan Data Pribadi (UU No. 27 Tahun 2022, disebut UU PDP).
    </p>
  ),
  sections: [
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
    {
      id: 'siapa-yang-melihat',
      title: 'Siapa yang bisa melihat data Anda',
      body: (
        <>
          <Sub>Di dalam BakulanKu</Sub>
          <List>
            <Item>
              <strong>Pedagang tempat Anda memesan</strong> melihat nama, nomor WhatsApp, dan isi pesanan Anda di tokonya,
              untuk melayani pesanan Anda.
            </Item>
            <Item><strong>Karyawan toko</strong>, melihat sesuai izin yang diberikan pemilik toko.</Item>
            <Item>
              <strong>Admin BakulanKu</strong> memeriksa pendaftaran dan mengelola toko, tetapi tidak melihat keuangan toko.
              Untuk membantu masalah keuangan, admin harus menulis alasan dan nomor tiket; aksesnya berbatas waktu dan
              tercatat.
            </Item>
          </List>
          <Sub>Penyedia layanan di luar BakulanKu</Sub>
          <List>
            <Item>
              <strong>WAZAP (wazap.bolinggo.org)</strong>, layanan pengirim pesan WhatsApp. WAZAP menerima nomor WhatsApp
              dan isi pesan, termasuk kode masuk. Lokasi servernya: <Fact name="wazapServerLocation" />. Pedagang boleh
              memasang sesi WhatsApp tokonya sendiri di WAZAP; pesan ke pembeli toko itu lalu dikirim dari nomor
              pedagang, dan kunci akses sesi disimpan terenkripsi di BakulanKu serta hanya dibuka saat mengirim pesan. Kami berencana
              pindah ke WhatsApp Business API resmi; bila pindah, halaman ini diperbarui.
            </Item>
            <Item>
              <strong>WhatsApp</strong>. Pesan sampai ke Anda lewat WhatsApp, sehingga juga mengikuti kebijakan privasi
              WhatsApp.
            </Item>
            <Item>
              <strong>Cloudflare</strong>, layanan jaringan yang mengantar dan melindungi lalu lintas situs. Permintaan dari
              HP Anda, termasuk alamat IP, melewati jaringan ini.
            </Item>
            <Item>
              <strong>MapTiler</strong>, penyedia gambar peta di halaman &quot;Cari lapak&quot;, di pemilih lokasi lapak, dan di pemilih titik pengantaran saat memesan. Saat peta dibuka, HP Anda meminta
              potongan gambar peta langsung ke server MapTiler, sehingga alamat IP dan area peta yang Anda lihat sampai ke
              sana. Lokasi GPS Anda, bila Anda mengizinkan, hanya dipakai di HP untuk memusatkan peta dan tidak dikirim ke MapTiler. Titik pengantaran yang Anda pilih dikirim ke BakulanKu bersama pesanan, bukan ke MapTiler.
            </Item>
          </List>
          <P>
            Jaringan Cloudflare, WhatsApp, dan MapTiler dapat memproses data di luar Indonesia. Data pesanan, buku kas, dan akun Anda
            tetap disimpan di server di Indonesia.
          </P>
          <P>Selain pihak di atas, kami tidak membagikan data pribadi Anda, kecuali bila diwajibkan hukum.</P>
        </>
      ),
    },
    {
      id: 'cookie',
      title: 'Cookie dan penyimpanan di HP',
      body: (
        <>
          <P>
            BakulanKu memakai dua cookie. Cookie sesi membuat Anda tetap masuk. Lamanya mengikuti peran Anda di BakulanKu dan
            lebih singkat bila Anda lama tidak aktif; rinciannya ada di tabel masa simpan data.
          </P>
          <P>
            Cookie perangkat dipasang saat Anda masuk, supaya BakulanKu bisa mengenali HP atau komputer yang sama dan memberi
            tahu pemilik toko bila ada masuk dari perangkat baru. Cookie ini berisi kode acak, bukan data pribadi, dan berlaku
            1 tahun. Di server hanya disimpan bentuk acaknya (hash), bukan kodenya. Cookie ini tidak dipakai untuk iklan atau
            melacak Anda di situs lain.
          </P>
          <P>
            Situs juga bisa menyimpan halaman dan isi keranjang di HP Anda, supaya tetap jalan saat sinyal lemah. Kami tidak
            memasang cookie iklan atau pelacak dari pihak lain.
          </P>
        </>
      ),
    },
    {
      id: 'masa-simpan',
      title: 'Berapa lama data disimpan',
      body: (
        <Terms
          items={[
            ['Kode masuk (OTP)', `Disimpan dalam bentuk acak (hash) dan hangus setelah ${OTP_MINUTES} menit.`],
            ['Pesan WhatsApp yang menunggu dikirim', `Dihapus begitu terkirim. Bila gagal, paling lama ${FAILED_MESSAGE_MINUTES} menit.`],
            ['Sesi masuk pembeli', sessionText('pembeli')],
            ['Sesi masuk pemilik toko', sessionText('pemilik')],
            ['Sesi masuk karyawan', sessionText('karyawan')],
            ['Sesi masuk admin platform', sessionText('admin')],
            [
              'Catatan sesi yang sudah berakhir',
              'Baris sesi beserta tanda perangkat (hash dan nama singkat) dihapus otomatis tiap malam, 30 hari setelah sesi berakhir atau Anda keluar.',
            ],
            [
              'Pesanan dan buku kas',
              <>
                Catatan uang tidak bisa diubah atau dihapus; koreksi dicatat sebagai transaksi baru. Masa simpan:{' '}
                <Fact name="retentionOrders" />.
              </>,
            ],
            ['Jejak audit', 'Tidak bisa diubah atau dihapus. Disimpan paling sedikit 5 tahun.'],
            ['Pendaftaran pedagang yang ditolak', <Fact key="r" name="retentionRegistration" />],
            [
              'Akun dan toko yang ditutup',
              <>
                <Fact name="retentionAccount" />. Turun paket tidak menghapus data.
              </>,
            ],
            ['Cadangan harian', <Fact key="b" name="retentionBackup" />],
          ]}
        />
      ),
    },
    {
      id: 'hak-anda',
      title: 'Hak Anda dan cara memakainya',
      body: (
        <>
          <P>Menurut UU PDP, Anda berhak:</P>
          <List>
            <Item>Mendapat penjelasan tentang pemakaian data Anda, seperti di halaman ini.</Item>
            <Item>Melihat data Anda dan meminta salinannya.</Item>
            <Item>Memperbaiki data yang salah atau kurang.</Item>
            <Item>
              Menghapus data atau meminta pemakaiannya dihentikan. Catatan uang dan jejak audit tetap disimpan selama masa
              simpannya, karena tidak boleh hilang.
            </Item>
            <Item>Menarik persetujuan yang pernah Anda berikan.</Item>
            <Item>Meminta pemakaian data ditunda atau dibatasi.</Item>
            <Item>Menolak keputusan yang hanya dibuat oleh sistem secara otomatis bila berdampak besar bagi Anda.</Item>
            <Item>Meminta data Anda dalam bentuk yang bisa dibaca komputer, untuk dipindahkan ke layanan lain.</Item>
            <Item>Menggugat dan meminta ganti rugi bila ada pelanggaran atas data Anda.</Item>
          </List>
          <Sub>Caranya</Sub>
          <List ordered>
            <Item>
              Hubungi kami lewat WhatsApp <SupportPhone /> atau email <Fact name="contactEmail" />. Sebutkan
              permintaan Anda.
            </Item>
            <Item>Kami memastikan permintaan itu dari Anda, misalnya dengan kode ke nomor WhatsApp Anda.</Item>
            <Item>
              Kami menanggapi dalam batas waktu UU PDP: paling lambat 3 × 24 jam untuk permintaan melihat dan memperbaiki
              data.
            </Item>
          </List>
          <P>
            Untuk data pesanan di satu toko, Anda juga bisa menghubungi pedagangnya langsung. Bila tanggapan kami
            tidak memuaskan, Anda bisa mengadu ke lembaga pelindungan data pribadi yang ditetapkan pemerintah.
          </P>
        </>
      ),
    },
    {
      id: 'keamanan',
      title: 'Cara kami menjaga data',
      body: (
        <>
          <List>
            <Item>Masuk memakai kode sekali pakai lewat WhatsApp. Percobaan dibatasi, dan kodenya tidak disimpan apa adanya.</Item>
            <Item>Pemisahan data antartoko diuji otomatis setiap kali aplikasi diubah.</Item>
            <Item>Buku kas dan jejak audit tidak bisa diubah atau dihapus.</Item>
            <Item>Ganti rekening pencairan wajib memakai kode ke WhatsApp pemilik toko, dan tercatat.</Item>
            <Item>Nomor HP, kode masuk, dan link rahasia tidak ditulis ke catatan sistem (log).</Item>
            <Item>Link pesanan bersifat rahasia. Jangan bagikan link itu ke orang lain.</Item>
          </List>
          <P>
            Bila terjadi kebocoran data, kami memberi tahu Anda dan lembaga yang berwenang paling lambat 3 × 24 jam, sesuai
            UU PDP.
          </P>
          <P>
            Tidak ada sistem yang aman sepenuhnya. Jaga HP Anda, dan jangan berikan kode masuk kepada siapa pun, termasuk
            yang mengaku dari BakulanKu.
          </P>
        </>
      ),
    },
    {
      id: 'anak',
      title: 'Anak-anak',
      body: (
        <P>
          BakulanKu dibuat untuk pedagang dan pembeli belanja harian, bukan untuk anak. Batas usia pengguna:{' '}
          <Fact name="minimumAge" />. Sesuai UU PDP, data anak hanya boleh dipakai dengan persetujuan orang tua atau wali.
        </P>
      ),
    },
    {
      id: 'perubahan',
      title: 'Perubahan kebijakan ini',
      body: (
        <P>
          Bila kebijakan ini berubah, tanggal di atas ikut berubah. Perubahan penting kami beri tahu di aplikasi atau lewat
          WhatsApp sebelum berlaku.
        </P>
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
            ['Pejabat pelindungan data pribadi', <Fact key="d" name="dataProtectionOfficer" />],
          ]}
        />
      ),
    },
  ],
};
