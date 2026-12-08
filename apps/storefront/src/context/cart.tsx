import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { Cart } from '@/lib/types';
import { useAuth } from './auth';

type CartState = {
  cart: Cart | null;
  /** Sets the quantity of one product option; throws ApiError (MOQ, stock…) for the caller to show. */
  setQuantity: (skuId: string, quantity: number) => Promise<Cart>;
  remove: (skuId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const CartContext = createContext<CartState | null>(null);

/** The signed-in user's server-side cart, shared by the header badge and the cart page. */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Remember whose cart this is, so a previous account's cart never shows after a switch.
  const [owned, setOwned] = useState<{ userId: string; cart: Cart | null } | null>(null);
  const userId = user?.id ?? null;
  const setCart = useCallback((cart: Cart | null) => userId && setOwned({ userId, cart }), [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setCart(await api.get<Cart>('/cart').catch(() => null));
  }, [userId, setCart]);

  // Load the cart from the server when the signed-in account changes. The state is only set
  // after the request resolves, so this is a genuine sync with an external system.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh();
  }, [refresh]);

  // Pick up changes made on another device when the app comes back to the foreground.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const setQuantity = useCallback(async (skuId: string, quantity: number) => {
    const next = await api.put<Cart>(`/cart/items/${skuId}`, { quantity });
    setCart(next);
    return next;
  }, [setCart]);

  const remove = useCallback(async (skuId: string) => {
    setCart(await api.delete<Cart>(`/cart/items/${skuId}`));
  }, [setCart]);

  return <CartContext.Provider value={{ cart: owned && owned.userId === userId ? owned.cart : null, setQuantity, remove, refresh }}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
