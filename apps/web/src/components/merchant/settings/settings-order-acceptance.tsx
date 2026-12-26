import { SwitchField } from '@/components/ui/form-controls';
import { type SettingsForm as Form } from '@/lib/store/settings';

/** Switches for taking online orders, auto accept, search listing and the stock digest. */
export function OrderAcceptanceSection({ form, change }: { form: Form; change: (values: Partial<Form>) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
        Penerimaan Pesanan
      </p>
      <SwitchField
        label="Terima pesanan online"
        description="Matikan saat libur. Halaman toko tetap bisa dilihat."
        checked={form.acceptsOnlineOrders}
        onChange={(acceptsOnlineOrders) => change({ acceptsOnlineOrders })}
      />
      <SwitchField
        label="Terima otomatis"
        description="Pesanan barang kemasan yang stoknya cukup langsung diterima."
        checked={form.autoAccept}
        onChange={(autoAccept) => change({ autoAccept })}
      />
      <SwitchField
        label="Tampil di pencarian lapak"
        description="Pembeli bisa menemukan toko Anda lewat menu Cari lapak. Bila dimatikan, toko tetap bisa dibuka lewat link."
        checked={form.searchable}
        onChange={(searchable) => change({ searchable })}
      />
      <SwitchField
        label="Ringkasan stok lewat WhatsApp"
        description="Sekali sehari, mulai pukul 08.00, kami kabari Anda barang yang habis atau hampir habis. Tidak dikirim bila semua stok aman."
        checked={form.lowStockDigest}
        onChange={(lowStockDigest) => change({ lowStockDigest })}
      />
    </div>
  );
}
