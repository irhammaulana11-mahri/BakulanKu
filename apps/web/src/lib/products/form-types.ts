/** Draft and request types of the product form. */
import { apiSchema, type ProductKind } from '@bakulanku/shared';
import type { z } from 'zod';
import type { MerchantAccess } from '@/lib/merchant/access';

export type ProductBody = z.input<typeof apiSchema.productBody>;

export type ProductPatch = z.input<typeof apiSchema.productPatchBody>;

export interface WholesaleDraft {
  price: number | null;
  /** As typed, e.g. "12" or "2,5". */
  minQuantity: string;
}

export interface UnitDraft {
  /** React key; stable while editing. */
  key: string;
  /** Set for a unit that already exists. */
  id?: string;
  name: string;
  /** Base units in one of this unit, as typed. */
  content: string;
  price: number | null;
  wholesale: WholesaleDraft | null;
}

export interface ProductForm {
  kind: ProductKind | null;
  name: string;
  barcode: string;
  /** '' means no category. */
  categoryId: string;
  unit: string;
  price: number | null;
  wholesale: WholesaleDraft | null;
  /** Always on for packaged goods. */
  tracksStock: boolean;
  /** A raw material of recipes: never sold, so no price; its stock is always kept. */
  isIngredient: boolean;
  /** Optional service duration in hours (1-720) for laundry services. */
  serviceDurationHours: string;
  initialStock: string;
  minStock: string;
  units: UnitDraft[];
  isActive: boolean;
  inStock: boolean;
}

export interface FormContext {
  access: Pick<MerchantAccess, 'multiUnit' | 'wholesale' | 'lowStockAlert'>;
  /** Tobacco category chosen, or the product already is tobacco (that cannot be undone). */
  tobacco: boolean;
}

export type FormErrors = Record<string, string>;
