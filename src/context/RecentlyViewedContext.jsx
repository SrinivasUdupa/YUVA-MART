import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { enrichProductsWithPublicMeta } from '../services/storefrontService';

const STOREFRONT_KEY = 'ym_recently_viewed_v1';
const MAX_ITEMS = 12;

const RecentlyViewedContext = createContext(null);

export function RecentlyViewedProvider({ children }) {
  const [recentIds, setRecentIds] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STOREFRONT_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const recordViewed = useCallback((productId) => {
    if (!productId) return;
    setRecentIds((prev) => {
      const next = [productId, ...prev.filter((id) => id !== productId)].slice(0, MAX_ITEMS);
      try {
        localStorage.setItem(STOREFRONT_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  }, []);

  return (
    <RecentlyViewedContext.Provider value={{ recentIds, recordViewed }}>
      {children}
    </RecentlyViewedContext.Provider>
  );
}

export function useRecentlyViewed() {
  const ctx = useContext(RecentlyViewedContext);
  if (!ctx) throw new Error('useRecentlyViewed must be used within RecentlyViewedProvider');
  return ctx;
}

export function useRecentlyViewedProducts(excludeId = null) {
  const { recentIds } = useRecentlyViewed();
  const [products, setProducts] = useState([]);

  useEffect(() => {
    const ids = recentIds.filter((id) => id !== excludeId).slice(0, 8);
    if (ids.length === 0 || !isSupabaseConfigured || !supabase) {
      setProducts([]);
      return;
    }
    let active = true;
    supabase
      .from('products')
      .select(
        `
        id, name, slug, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, has_variants,
        brand:brands(id, name, slug),
        category:categories(id, name, slug),
        images:product_images(id, storage_path, is_primary, sort_order),
        variants:product_variants(id, title, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, status)
      `
      )
      .in('id', ids)
      .eq('status', 'active')
      .then(async ({ data }) => {
        if (!active || !data) return;
        const map = new Map(data.map((p) => [p.id, p]));
        const ordered = ids.map((id) => map.get(id)).filter(Boolean);
        const enriched = await enrichProductsWithPublicMeta(ordered).catch(() => ordered);
        if (active) setProducts(enriched);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [recentIds, excludeId]);

  return products;
}
