import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useCustomerAuth } from './CustomerAuthContext';

const CartContext = createContext(null);
const GUEST_CART_KEY = 'ym_guest_cart_v1';

function readGuestCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_CART_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeGuestCart(items) {
  try {
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function CartProvider({ children }) {
  const { customerProfile } = useCustomerAuth();
  const [items, setItems] = useState(readGuestCart); // [{ id?, product_id, variant_id, quantity }]
  const [cartId, setCartId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [loading, setLoading] = useState(false);

  const syncAndFetchDbCart = useCallback(async (custId) => {
    if (!supabase || !custId) return;
    setLoading(true);
    try {
      let { data: cart } = await supabase
        .from('carts')
        .select('id')
        .eq('customer_id', custId)
        .maybeSingle();

      if (!cart) {
        const { data: created } = await supabase
          .from('carts')
          .insert({ customer_id: custId })
          .select('id')
          .single();
        cart = created;
      }
      if (!cart) return;
      setCartId(cart.id);

      // Load existing DB items
      const { data: existingRows } = await supabase
        .from('cart_items')
        .select('id, product_id, variant_id, quantity')
        .eq('cart_id', cart.id);

      const guestItems = readGuestCart();
      if (guestItems.length > 0) {
        for (const gi of guestItems) {
          const match = (existingRows || []).find(
            (r) => r.product_id === gi.product_id && (r.variant_id || null) === (gi.variant_id || null)
          );
          if (match) {
            const mergedQty = Math.min(50, match.quantity + gi.quantity);
            await supabase.from('cart_items').update({ quantity: mergedQty }).eq('id', match.id);
          } else {
            await supabase.from('cart_items').insert({
              cart_id: cart.id,
              product_id: gi.product_id,
              variant_id: gi.variant_id || null,
              quantity: Math.min(50, Math.max(1, gi.quantity)),
            });
          }
        }
        writeGuestCart([]);
      }

      const { data: finalRows } = await supabase
        .from('cart_items')
        .select('id, product_id, variant_id, quantity')
        .eq('cart_id', cart.id)
        .order('created_at', { ascending: true });

      setItems(
        (finalRows || []).map((r) => ({
          id: r.id,
          product_id: r.product_id,
          variant_id: r.variant_id || null,
          quantity: r.quantity,
        }))
      );
    } catch (err) {
      console.warn('Cart sync failed:', err?.message || err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (customerProfile?.id) {
      syncAndFetchDbCart(customerProfile.id);
    } else {
      setCartId(null);
      setItems(readGuestCart());
    }
  }, [customerProfile?.id, syncAndFetchDbCart]);

  const addItem = async ({ productId, variantId = null, quantity = 1, openDrawer = true }) => {
    const qtyToAdd = Math.max(1, Math.min(50, Number(quantity) || 1));
    const match = items.find(
      (i) => i.product_id === productId && (i.variant_id || null) === (variantId || null)
    );

    if (customerProfile?.id && cartId && supabase) {
      if (match?.id) {
        const nextQty = Math.min(50, match.quantity + qtyToAdd);
        const { error } = await supabase
          .from('cart_items')
          .update({ quantity: nextQty })
          .eq('id', match.id);
        if (error) throw error;
        setItems((prev) =>
          prev.map((i) => (i.id === match.id ? { ...i, quantity: nextQty } : i))
        );
      } else {
        const { data, error } = await supabase
          .from('cart_items')
          .insert({
            cart_id: cartId,
            product_id: productId,
            variant_id: variantId || null,
            quantity: qtyToAdd,
          })
          .select('id, product_id, variant_id, quantity')
          .single();
        if (error) throw error;
        setItems((prev) => [...prev, { ...data, variant_id: data.variant_id || null }]);
      }
      if (openDrawer) setDrawerOpen(true);
      return;
    }

    // Guest localStorage cart (never duplicates product+variant lines)
    let next;
    if (match) {
      next = items.map((i) =>
        i.product_id === productId && (i.variant_id || null) === (variantId || null)
          ? { ...i, quantity: Math.min(50, i.quantity + qtyToAdd) }
          : i
      );
    } else {
      next = [...items, { product_id: productId, variant_id: variantId || null, quantity: qtyToAdd }];
    }
    setItems(next);
    writeGuestCart(next);
    if (openDrawer) setDrawerOpen(true);
  };

  const updateQuantity = async (productId, variantId = null, nextQuantity) => {
    const qty = Number(nextQuantity);
    if (qty <= 0) {
      await removeItem(productId, variantId);
      return;
    }
    const clamped = Math.min(50, Math.max(1, qty));
    const match = items.find(
      (i) => i.product_id === productId && (i.variant_id || null) === (variantId || null)
    );
    if (!match) return;

    if (customerProfile?.id && cartId && supabase && match.id) {
      const { error } = await supabase
        .from('cart_items')
        .update({ quantity: clamped })
        .eq('id', match.id);
      if (error) throw error;
      setItems((prev) =>
        prev.map((i) => (i.id === match.id ? { ...i, quantity: clamped } : i))
      );
      return;
    }

    const next = items.map((i) =>
      i.product_id === productId && (i.variant_id || null) === (variantId || null)
        ? { ...i, quantity: clamped }
        : i
    );
    setItems(next);
    writeGuestCart(next);
  };

  const removeItem = async (productId, variantId = null) => {
    const match = items.find(
      (i) => i.product_id === productId && (i.variant_id || null) === (variantId || null)
    );
    if (!match) return;

    if (customerProfile?.id && cartId && supabase && match.id) {
      const { error } = await supabase.from('cart_items').delete().eq('id', match.id);
      if (error) throw error;
      setItems((prev) => prev.filter((i) => i.id !== match.id));
      return;
    }

    const next = items.filter(
      (i) => !(i.product_id === productId && (i.variant_id || null) === (variantId || null))
    );
    setItems(next);
    writeGuestCart(next);
  };

  const clearCart = async () => {
    if (customerProfile?.id && cartId && supabase) {
      await supabase.from('cart_items').delete().eq('cart_id', cartId);
    }
    setItems([]);
    setCouponCode('');
    writeGuestCart([]);
  };

  const totalCount = items.reduce((sum, i) => sum + Number(i.quantity || 0), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalCount,
        loading,
        drawerOpen,
        setDrawerOpen,
        couponCode,
        setCouponCode,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        refreshCart: () => (customerProfile?.id ? syncAndFetchDbCart(customerProfile.id) : null),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
