import { Fact, Item, List, P, Sub, Terms } from '@/components/info/prose';
import { SupportPhone } from '@/components/support/support-contact';
import type { InfoPageContent } from '@/lib/info';

/** Your rights, security, children, changes to this policy, and how to reach us. */
export const privacyRightsSections: InfoPageContent['sections'] = [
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
];
