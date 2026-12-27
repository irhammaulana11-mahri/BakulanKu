import { Fact, Item, List, P, Terms } from '@/components/info/prose';
import type { InfoPageContent } from '@/lib/info';

/** Prohibited use, suspension, liability, changes, law and contact. */
export const termsRulesSections: InfoPageContent['sections'] = [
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
];
