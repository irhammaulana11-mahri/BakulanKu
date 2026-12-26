/** Catalog routes: categories, products, recipes and the daily price list. The handlers live in `catalog-*.ts`. */
import type { Handler } from './auth';
import { categoryHandlers } from './catalog-categories';
import { dailyPriceHandlers } from './catalog-daily-prices';
import { productHandlers } from './catalog-products';
import { recipeHandlers } from './catalog-recipes';
import type { CatalogDeps } from './catalog-support';

export type { CatalogDeps } from './catalog-support';

export function catalogHandlers(deps: CatalogDeps): Record<string, Handler> {
  return {
    ...categoryHandlers(deps),
    ...productHandlers(deps),
    ...recipeHandlers(deps),
    ...dailyPriceHandlers(deps),
  };
}
