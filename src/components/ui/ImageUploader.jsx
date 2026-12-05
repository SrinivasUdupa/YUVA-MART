import { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 } from 'lucide-react';
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE_BYTES, STORAGE_BUCKET_PRODUCT_IMAGES } from '../../lib/constants';
import { getPublicProductImageUrl, supabase } from '../../lib/supabase';
import { useToast } from '../../context/ToastContext';

export function ImageUploader({
  productId,
  images = [],
  onUploadComplete,
  onSetPrimary,
  onReorder,
  onDelete,
}) {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!productId) {
      toast.error('Save product first', 'Create the product record before uploading images.');
      return;
    }

    setUploading(true);
    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        toast.error('Unsupported file type', `${file.name} must be JPEG, PNG, or WebP.`);
        continue;
      }
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        toast.error('File too large', `${file.name} exceeds the 5 MiB limit.`);
        continue;
      }

      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const storagePath = `products/${productId}/${safeName}`;

      const { error: uploadErr } = await supabase.storage
        .from(STORAGE_BUCKET_PRODUCT_IMAGES)
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        });

      if (uploadErr) {
        toast.error('Storage upload failed', uploadErr.message);
        continue;
      }

      try {
        await onUploadComplete({
          storage_path: storagePath,
          alt_text: file.name.replace(/\.[^.]+$/, ''),
          is_primary: images.length === 0,
          sort_order: images.length,
        });
      } catch (dbErr) {
        // Attempt Storage cleanup if Postgres insert fails
        await supabase.storage.from(STORAGE_BUCKET_PRODUCT_IMAGES).remove([storagePath]);
        toast.error(
          'Database save failed',
          `${dbErr.message}. Rolled back uploaded file from Storage.`
        );
      }
    }
    setUploading(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#222222]">Product Gallery</p>
          <p className="text-xs text-slate-500">
            JPEG, PNG, or WebP up to 5 MiB each. Stored in Supabase Storage bucket{' '}
            <code>{STORAGE_BUCKET_PRODUCT_IMAGES}</code>.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#FF6500] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E05600] disabled:opacity-50">
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          <span>{uploading ? 'Uploading...' : 'Upload Images'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={uploading || !productId}
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>
      </div>

      {!productId && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Save the product details first to enable image uploads.
        </p>
      )}

      {images.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((img, index) => {
            const url = getPublicProductImageUrl(img.storage_path);
            return (
              <li
                key={img.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="relative aspect-square bg-[#F7F7F7]">
                  {url ? (
                    <img
                      src={url}
                      alt={img.alt_text || 'Product image'}
                      className="h-full w-full object-contain p-2"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-slate-400">
                      Preview unavailable
                    </div>
                  )}
                  {img.is_primary && (
                    <span className="absolute left-2 top-2 rounded-full bg-[#FF6500] px-2 py-0.5 text-[11px] font-semibold text-white">
                      Primary
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-2.5 text-xs">
                  <button
                    type="button"
                    disabled={img.is_primary}
                    onClick={() => onSetPrimary?.(img)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    title="Set as primary image"
                  >
                    <Star className="h-3.5 w-3.5 text-[#FF6500]" aria-hidden="true" />
                    Primary
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onReorder?.(img, -1)}
                      aria-label="Move image earlier"
                      className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === images.length - 1}
                      onClick={() => onReorder?.(img, 1)}
                      aria-label="Move image later"
                      className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete?.(img)}
                      aria-label="Delete image"
                      className="rounded p-1 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        productId && (
          <p className="rounded-lg border border-dashed border-slate-300 bg-[#F7F7F7] px-4 py-6 text-center text-xs text-slate-500">
            No images uploaded yet for this product.
          </p>
        )
      )}
    </div>
  );
}
