'use client';

import { GOODS_CATEGORIES } from '@bakulanku/shared';
import { ProfileSection } from '@/components/profile/profile-section';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { TextField } from '@/components/ui/text-field';
import { type ResponseOf } from '@/lib/api';
import { GOODS_LABELS } from '@/lib/goods';

type GoodsCategory = (typeof GOODS_CATEGORIES)[number];
type StoreProfileData = ResponseOf<'getStoreProfile'>;
type MarketList = ResponseOf<'listMarkets'>;

export function StoreInfoSection({ savedStore, storeName, storeNameError, onNameChange, goodsCategory, onCategoryChange, marketId, onMarketChange, markets, stall, onStallChange }: {
  savedStore: StoreProfileData;
  storeName: string;
  storeNameError: string | undefined;
  onNameChange: (value: string) => void;
  goodsCategory: GoodsCategory;
  onCategoryChange: (value: GoodsCategory) => void;
  marketId: string;
  onMarketChange: (value: string) => void;
  markets: MarketList | undefined;
  stall: string;
  onStallChange: (value: string) => void;
}) {
  return (
      <ProfileSection
        title="Informasi Lapak"
        description="Nama toko, lokasi, patokan lapak, dan kategori utama yang tampil di halaman publik lapak dan hasil pencarian."
        meta={(
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted-foreground border">
            /{savedStore.slug}
          </span>
        )}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Nama lapak"
              value={storeName}
              maxLength={60}
              onChange={(e) => onNameChange(e.target.value)}
              error={storeNameError}
              required
            />
            <div className="space-y-1.5">
              <label htmlFor="store-category" className="block text-sm font-semibold text-foreground">
                Kategori dagangan utama
              </label>
              <select
                id="store-category"
                value={goodsCategory}
                onChange={(e) => onCategoryChange(e.target.value as GoodsCategory)}
                className="h-12 w-full cursor-pointer rounded-xl border border-border bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                {GOODS_CATEGORIES.map((key) => (
                  <option key={key} value={key}>{GOODS_LABELS[key]}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SearchDropdown
              label="Lokasi"
              value={marketId}
              onChange={onMarketChange}
              placeholder={markets ? 'Pilih lokasi…' : 'Memuat lokasi…'}
              searchPlaceholder="Cari nama lokasi atau kota…"
              options={(markets?.items ?? []).map((m) => ({ value: m.id, label: `${m.name}, ${m.city}` }))}
            />
            <TextField
              label="Patokan / nomor lapak / alamat"
              value={stall}
              maxLength={40}
              placeholder="Contoh: Blok B No. 12"
              onChange={(e) => onStallChange(e.target.value)}
            />
          </div>
        </div>
      </ProfileSection>
  );
}
