import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useCustomerAuth } from './CustomerAuthContext';

const WishlistContext = createContext(null);
const GUEST_WISHLIST_KEY = 'ym_guest_wishlist_v1';

function readGuestWishlist() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_WISHLIST_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeGuestWishlist(items) {
  try {
    localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function WishlistProvider({ children }) {
  const { customerProfile } = useCustomerAuth();
  const [items, setItems] = useState(readGuestWishlist);
  const [wishlistId, setWishlistId] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchDbWishlist = useCallback(async (custId) => {
    if (!supabase || !custId) return;
    setLoading(true);
    try {
      let { data: wl } = await supabase
        .from('wishlists')
        .select('id')
        .eq('customer_id', custId)
        .maybeSingle();

      if (!wl) {
        const { data: created } = await supabase
          .from('wishlists')
          .insert({ customer_id: custId })
          .select('id')
          .single();
        wl = created;
      }

      if (!wl) return;
      setWishlistId(wl.id);

      // Sync any guest wishlist items into DB on login
      const guestItems = readGuestWishlist();
      if (guestItems.length > 0) {
        for (const gi of guestItems) {
          await supabase
            .from('wishlist_items')
            .insert({
              wishlist_id: wl.id,
              product_id: gi.product_id,
              variant_id: gi.variant_id || null,
            })
            .then(() => {}, () => {});
        }
        writeGuestWishlist([]);
      }

      const { data: dbItems } = await supabase
        .from('wishlist_items')
        .select('id, product_id, variant_id, created_at')
        .eq('wishlist_id', wl.id)
        .order('created_at', { ascending: false });

      setItems(
        (dbItems || []).map((row) => ({
          id: row.id,
          product_id: row.product_id,
          variant_id: row.variant_id || null,
        }))
      );
    } catch (err) {
      console.warn('Wishlist sync failed:', err?.message || err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (customerProfile?.id) {
      fetchDbWishlist(customerProfile.id);
    } else {
      setWishlistId(null);
      setItems(readGuestWishlist());
    }
  }, [customerProfile?.id, fetchDbWishlist]);

  const isInWishlist = useCallback(
    (productId, variantId = null) =>
      items.some(
        (i) => i.product_id === productId && (variantId ? i.variant_id === variantId : true)
      ),
    [items]
  );

  const toggleWishlist = async (productId, variantId = null) => {
    const exists = items.find(
      (i) => i.product_id === productId && (i.variant_id || null) === (variantId || null)
    );

    if (customerProfile?.id && wishlistId && supabase) {
      if (exists) {
        await supabase.from('wishlist_items').delete().eq('id', exists.id);
        setItems((prev) => prev.filter((i) => i.id !== exists.id));
        return false;
      }
      const { data, error } = await supabase
        .from('wishlist_items')
        .insert({
          wishlist_id: wishlistId,
          product_id: productId,
          variant_id: variantId || null,
        })
        .select('id, product_id, variant_id')
        .single();
      if (error) throw error;
      setItems((prev) => [data, ...prev]);
      return true;
    }

    if (exists) {
      const next = items.filter(
        (i) => !(i.product_id === productId && (i.variant_id || null) === (variantId || null))
      );
      setItems(next);
      writeGuestWishlist(next);
      return false;
    }

    const next = [{ product_id: productId, variant_id: variantId || null }, ...items];
    setItems(next);
    writeGuestWishlist(next);
    return true;
  };

  const removeFromWishlist = async (productId, variantId = null) => {
    const target = items.find(
      (i) => i.product_id === productId && (i.variant_id || null) === (variantId || null)
    );
    if (!target) return;

    if (customerProfile?.id && wishlistId && supabase && target.id) {
      await supabase.from('wishlist_items').delete().eq('id', target.id);
      setItems((prev) => prev.filter((i) => i.id !== target.id));
      return;
    }

    const next = items.filter(
      (i) => !(i.product_id === productId && (i.variant_id || null) === (variantId || null))
    );
    setItems(next);
    writeGuestWishlist(next);
  };

  return (
    <WishlistContext.Provider
      value={{
        items,
        count: items.length,
        loading,
        isInWishlist,
        toggleWishlist,
        removeFromWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider');
  return ctx;
}
