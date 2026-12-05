import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { getPublicProductImageUrl } from '../../lib/supabase';

export function ProductImage({
  storagePath,
  alt = '',
  className = 'h-full w-full object-contain',
  placeholderText = 'No image',
  loading = 'lazy',
}) {
  const src = getPublicProductImageUrl(storagePath);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-slate-400">
        <Package className="h-6 w-6 opacity-70" aria-hidden="true" />
        {placeholderText && <span className="text-[11px] font-medium">{placeholderText}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
