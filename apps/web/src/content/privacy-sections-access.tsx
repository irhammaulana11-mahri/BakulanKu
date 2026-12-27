import { Fact, Item, List, P, Sub, Terms } from '@/components/info/prose';
import type { InfoPageContent } from '@/lib/info';
import { sessionText, OTP_MINUTES, FAILED_MESSAGE_MINUTES } from './privacy-shared';

/** Who sees the data, cookies, and how long each kind of data is kept. */
export const privacyAccessSections: InfoPageContent['sections'] = [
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
];
