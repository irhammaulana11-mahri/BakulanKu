import type { Quantity } from '@bakulanku/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cartLineKey, clearStoredCart, hydrateCart, readStoredCart, removeCartItem, setCartAllowSubstitute, setCartQuantity, summarizeCart, upsertCartItem, writeStoredCart, type CartItem, type PublicProduct } from '@/lib/buyer/cart';

/** The buyer's cart for one store: kept in this browser, restored after mount, and cleared once an order is placed. */
export function useStoreCart(slug: string, allProducts: PublicProduct[]) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);

  // Restore saved cart for this store after mount so SSR and first paint always match.
  useEffect(() => {
    setCart(readStoredCart(slug));
    setCartLoaded(true);
  }, [slug]);

  useEffect(() => {
    if (!cartLoaded) return;
    writeStoredCart(slug, cart);
  }, [slug, cart, cartLoaded]);

  const cartByLine = useMemo(() => {
    const map = new Map<string, CartItem>();
    for (const item of cart) map.set(cartLineKey(item.productId, item.unitId), item);
    return map;
  }, [cart]);

  const hydratedLines = useMemo(() => hydrateCart(cart, allProducts), [cart, allProducts]);
  const summary = useMemo(() => summarizeCart(hydratedLines), [hydratedLines]);

  const handleProductQuantity = useCallback((product: PublicProduct, unitId: string, quantity: Quantity) => {
    const unit = product.units.find((u) => u.id === unitId);
    setCart((prev) =>
      upsertCartItem(prev, {
        productId: product.id,
        unitId,
        quantity,
        fallbackName: product.name,
        fallbackUnit: unit?.name,
      }),
    );
  }, []);

  const handleCartQuantity = useCallback((productId: string, unitId: string, quantity: Quantity) => {
    setCart((prev) => setCartQuantity(prev, productId, unitId, quantity));
  }, []);

  const handleCartRemove = useCallback((productId: string, unitId: string) => {
    setCart((prev) => removeCartItem(prev, productId, unitId));
  }, []);

  const handleToggleSubstitute = useCallback((productId: string, unitId: string, allow: boolean) => {
    setCart((prev) => setCartAllowSubstitute(prev, productId, unitId, allow));
  }, []);

  const handleOrderCreated = useCallback(() => {
    setCart([]);
    clearStoredCart(slug);
  }, [slug]);

  return {
    cart, cartByLine, hydratedLines, summary,
    handleProductQuantity, handleCartQuantity, handleCartRemove, handleToggleSubstitute, handleOrderCreated,
  };
}
