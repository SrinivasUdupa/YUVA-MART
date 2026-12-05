import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, Layers, Plus, Trash2 } from 'lucide-react';
import {
  addProductImage,
  createProductOption,
  deleteProductImage,
  deleteProductOption,
  deleteProductVariant,
  getProductDetail,
  listActiveBrands,
  listAllCategories,
  saveProduct,
  saveProductVariant,
  setPrimaryProductImage,
  swapProductImageOrder,
} from '../services/catalogService';
import { ENTITY_STATUSES } from '../lib/constants';
import { buildOptionSignature, formatINR, slugify, validatePricingFields } from '../lib/formatters';
import { getPublicProductImageUrl } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorState, LoadingState } from '../components/ui/States';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ImageUploader } from '../components/ui/ImageUploader';
import { FormField, SelectInput, TextareaInput, TextInput } from '../components/ui/FormField';

const INITIAL_PRODUCT = {
  name: '',
  slug: '',
  sku: '',
  brand_id: '',
  category_id: '',
  short_description: '',
  description: '',
  status: 'draft',
  has_variants: false,
  mrp: '',
  selling_price: '',
  promo_price: '',
  weight_grams: '',
  length_cm: '',
  width_cm: '',
  height_cm: '',
  warranty_info: '',
  return_info: '',
};

export function ProductFormPage() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const { adminProfile } = useAuth();
  const toast = useToast();

  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(INITIAL_PRODUCT);
  const [images, setImages] = useState([]);
  const [options, setOptions] = useState([]);
  const [variants, setVariants] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  // New option form
  const [optName, setOptName] = useState('');
  const [optValues, setOptValues] = useState('');
  const [addingOpt, setAddingOpt] = useState(false);

  // New variant form
  const [varForm, setVarForm] = useState({
    sku: '',
    title: '',
    mrp: '',
    selling_price: '',
    promo_price: '',
    weight_grams: '',
    selectedValues: {}, // optionId -> { optionName, valueId, value }
  });
  const [addingVar, setAddingVar] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bList, cList] = await Promise.all([listActiveBrands(), listAllCategories()]);
      setBrands(bList);
      setCategories(cList);

      if (!isNew) {
        const detail = await getProductDetail(id);
        setForm({
          name: detail.name || '',
          slug: detail.slug || '',
          sku: detail.sku || '',
          brand_id: detail.brand_id || '',
          category_id: detail.category_id || '',
          short_description: detail.short_description || '',
          description: detail.description || '',
          status: detail.status || 'draft',
          has_variants: Boolean(detail.has_variants),
          mrp: detail.mrp ?? '',
          selling_price: detail.selling_price ?? '',
          promo_price: detail.promo_price ?? '',
          weight_grams: detail.weight_grams ?? '',
          length_cm: detail.length_cm ?? '',
          width_cm: detail.width_cm ?? '',
          height_cm: detail.height_cm ?? '',
          warranty_info: detail.warranty_info || '',
          return_info: detail.return_info || '',
        });
        setImages(detail.images || []);
        setOptions(detail.options || []);
        setVariants(detail.variants || []);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load product.');
    } finally {
      setLoading(false);
    }
  }, [id, isNew]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.slug.trim() || !form.sku.trim() || !form.brand_id || !form.category_id) {
      toast.error('Missing required fields', 'Name, slug, SKU, brand, and category are required.');
      return;
    }

    if (!form.has_variants && form.selling_price !== '') {
      const priceErrors = validatePricingFields({
        mrp: form.mrp,
        sellingPrice: form.selling_price,
        promoPrice: form.promo_price,
      });
      if (priceErrors.length > 0) {
        toast.error('Invalid pricing', priceErrors[0]);
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await saveProduct({ ...form, id: isNew ? null : id }, adminProfile);
      toast.success(isNew ? 'Product created' : 'Product updated');
      if (isNew) {
        navigate(`/admin/products/${saved.id}`, { replace: true });
      } else {
        loadData();
      }
    } catch (err) {
      toast.error('Save failed', err?.message || 'Verify unique SKU and slug.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddOption = async (e) => {
    e.preventDefault();
    if (!optName.trim() || !optValues.trim()) {
      toast.error('Option required', 'Provide an option name (e.g., Color) and comma-separated values.');
      return;
    }
    setAddingOpt(true);
    try {
      await createProductOption(id, optName, optValues);
      setOptName('');
      setOptValues('');
      toast.success('Option added');
      loadData();
    } catch (err) {
      toast.error('Failed to add option', err?.message);
    } finally {
      setAddingOpt(false);
    }
  };

  const handleAddVariant = async (e) => {
    e.preventDefault();
    if (!varForm.sku.trim() || varForm.selling_price === '') {
      toast.error('Validation error', 'Variant SKU and selling price are required.');
      return;
    }

    const priceErrors = validatePricingFields({
      mrp: varForm.mrp,
      sellingPrice: varForm.selling_price,
      promoPrice: varForm.promo_price,
    });
    if (priceErrors.length > 0) {
      toast.error('Invalid variant pricing', priceErrors[0]);
      return;
    }

    const selectedArr = Object.values(varForm.selectedValues).filter((v) => v?.valueId);
    if (options.length > 0 && selectedArr.length !== options.length) {
      toast.error('Select all options', 'Choose a value for every configured product option.');
      return;
    }

    const optionSignature = buildOptionSignature(selectedArr);
    const duplicate = variants.some((v) => v.option_signature === optionSignature);
    if (duplicate) {
      toast.error('Duplicate variant combination', 'A variant with this exact option combination already exists.');
      return;
    }

    const autoTitle =
      varForm.title.trim() ||
      (selectedArr.length > 0 ? selectedArr.map((s) => s.value).join(' / ') : form.name);

    setAddingVar(true);
    try {
      await saveProductVariant(
        id,
        {
          sku: varForm.sku,
          title: autoTitle,
          option_signature: optionSignature,
          mrp: varForm.mrp,
          selling_price: varForm.selling_price,
          promo_price: varForm.promo_price,
          weight_grams: varForm.weight_grams,
          status: 'active',
        },
        selectedArr.map((s) => s.valueId),
        adminProfile
      );
      setVarForm({
        sku: '',
        title: '',
        mrp: '',
        selling_price: '',
        promo_price: '',
        weight_grams: '',
        selectedValues: {},
      });
      toast.success('Variant created');
      loadData();
    } catch (err) {
      toast.error('Failed to add variant', err?.message);
    } finally {
      setAddingVar(false);
    }
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  const brandLabel = brands.find((b) => b.id === form.brand_id)?.name || 'Unselected brand';
  const catLabel = categories.find((c) => c.id === form.category_id)?.name || 'Unselected category';
  const primaryImage = images.find((i) => i.is_primary) || images[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isNew ? 'Add Product' : `Edit Product: ${form.name}`}
        description="Configure multi-brand product details, dynamic options/variants, and Storage gallery."
        breadcrumbs={[
          { label: 'Catalogue' },
          { label: 'Products', to: '/admin/products' },
          { label: isNew ? 'Add Product' : form.sku },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {!isNew && (
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#FF6500]"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                {showPreview ? 'Hide Preview' : 'Admin Preview'}
              </button>
            )}
            <Link
              to="/admin/products"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Products
            </Link>
          </div>
        }
      />

      {showPreview && (
        <div className="rounded-xl border border-[#FF6500]/30 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#FF6500]">
              Admin Product Summary Preview
            </span>
            <StatusBadge status={form.status} />
          </div>
          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#F7F7F7]">
              {primaryImage ? (
                <img
                  src={getPublicProductImageUrl(primaryImage.storage_path)}
                  alt={form.name}
                  className="h-full w-full object-contain p-2"
                />
              ) : (
                <span className="text-xs text-slate-400">No primary image</span>
              )}
            </div>
            <div className="space-y-1.5 text-sm">
              <p className="text-xs text-slate-500">
                {brandLabel} · {catLabel}
              </p>
              <h2 className="text-lg font-bold text-[#222222]">{form.name}</h2>
              <p className="text-slate-600">{form.short_description || 'No short description'}</p>
              <p className="pt-1 font-bold text-[#FF6500]">
                {form.has_variants
                  ? `${variants.length} configured variant(s)`
                  : form.selling_price
                    ? formatINR(form.selling_price)
                    : 'Price not set'}
              </p>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSaveProduct} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#222222]">Core Product Information</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField id="prod-name" label="Product Name" required>
            <TextInput
              id="prod-name"
              value={form.name}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  name: e.target.value,
                  slug: isNew ? slugify(e.target.value) : f.slug,
                }))
              }
            />
          </FormField>

          <FormField id="prod-slug" label="Slug" required>
            <TextInput
              id="prod-slug"
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))}
            />
          </FormField>

          <FormField id="prod-sku" label="Master SKU" required>
            <TextInput
              id="prod-sku"
              value={form.sku}
              onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
              placeholder="YM-ELEC-001"
            />
          </FormField>

          <FormField id="prod-brand" label="Brand" required>
            <SelectInput
              id="prod-brand"
              value={form.brand_id}
              onChange={(e) => setForm((f) => ({ ...f, brand_id: e.target.value }))}
            >
              <option value="">Select brand...</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField id="prod-category" label="Category / Subcategory" required>
            <SelectInput
              id="prod-category"
              value={form.category_id}
              onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
            >
              <option value="">Select category...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parent_id ? '↳ ' : ''}
                  {c.name}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField id="prod-status" label="Status">
            <SelectInput
              id="prod-status"
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
            >
              {ENTITY_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </SelectInput>
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField id="prod-short-desc" label="Short Description">
            <TextareaInput
              id="prod-short-desc"
              rows={2}
              value={form.short_description}
              onChange={(e) => setForm((f) => ({ ...f, short_description: e.target.value }))}
            />
          </FormField>
          <FormField id="prod-desc" label="Full Description">
            <TextareaInput
              id="prod-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </FormField>
        </div>

        <div className="rounded-lg border border-slate-200 bg-[#F7F7F7] p-4">
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#222222]">
            <input
              type="checkbox"
              checked={form.has_variants}
              onChange={(e) => setForm((f) => ({ ...f, has_variants: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-[#FF6500] focus:ring-[#FF6500]"
            />
            <span>This product has variants (e.g., Size, Color, Storage, Material)</span>
          </label>
          {!form.has_variants && (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField id="prod-mrp" label="MRP (INR)">
                <TextInput
                  id="prod-mrp"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.mrp}
                  onChange={(e) => setForm((f) => ({ ...f, mrp: e.target.value }))}
                />
              </FormField>
              <FormField id="prod-sp" label="Selling Price (INR)">
                <TextInput
                  id="prod-sp"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.selling_price}
                  onChange={(e) => setForm((f) => ({ ...f, selling_price: e.target.value }))}
                />
              </FormField>
              <FormField id="prod-promo" label="Promo Price (INR, Optional)">
                <TextInput
                  id="prod-promo"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.promo_price}
                  onChange={(e) => setForm((f) => ({ ...f, promo_price: e.target.value }))}
                />
              </FormField>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <FormField id="prod-weight" label="Weight (grams)">
            <TextInput
              id="prod-weight"
              type="number"
              step="0.01"
              min="0"
              value={form.weight_grams}
              onChange={(e) => setForm((f) => ({ ...f, weight_grams: e.target.value }))}
            />
          </FormField>
          <FormField id="prod-len" label="Length (cm)">
            <TextInput
              id="prod-len"
              type="number"
              step="0.01"
              min="0"
              value={form.length_cm}
              onChange={(e) => setForm((f) => ({ ...f, length_cm: e.target.value }))}
            />
          </FormField>
          <FormField id="prod-wid" label="Width (cm)">
            <TextInput
              id="prod-wid"
              type="number"
              step="0.01"
              min="0"
              value={form.width_cm}
              onChange={(e) => setForm((f) => ({ ...f, width_cm: e.target.value }))}
            />
          </FormField>
          <FormField id="prod-hgt" label="Height (cm)">
            <TextInput
              id="prod-hgt"
              type="number"
              step="0.01"
              min="0"
              value={form.height_cm}
              onChange={(e) => setForm((f) => ({ ...f, height_cm: e.target.value }))}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField id="prod-warranty" label="Warranty Info (Optional)">
            <TextInput
              id="prod-warranty"
              value={form.warranty_info}
              onChange={(e) => setForm((f) => ({ ...f, warranty_info: e.target.value }))}
            />
          </FormField>
          <FormField id="prod-return" label="Return Info (Optional)">
            <TextInput
              id="prod-return"
              value={form.return_info}
              onChange={(e) => setForm((f) => ({ ...f, return_info: e.target.value }))}
            />
          </FormField>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#FF6500] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
          >
            {saving ? 'Saving...' : isNew ? 'Create Product' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Product Gallery */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <ImageUploader
          productId={isNew ? null : id}
          images={images}
          onUploadComplete={async (imgPayload) => {
            await addProductImage(id, imgPayload);
            toast.success('Image uploaded');
            loadData();
          }}
          onSetPrimary={async (img) => {
            await setPrimaryProductImage(id, img.id);
            toast.success('Primary image updated');
            loadData();
          }}
          onReorder={async (img, dir) => {
            const idx = images.findIndex((i) => i.id === img.id);
            const target = images[idx + dir];
            if (!target) return;
            await swapProductImageOrder(img, target);
            loadData();
          }}
          onDelete={async (img) => {
            await deleteProductImage(img);
            toast.success('Image deleted');
            loadData();
          }}
        />
      </section>

      {/* Variants & Configurable Options */}
      {!isNew && form.has_variants && (
        <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-[#FF6500]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-[#222222]">Configurable Options & Variants</h2>
              <p className="text-xs text-slate-500">
                Define product attributes (e.g., Color, Size, Capacity) and add valid variants explicitly. Duplicate combinations are blocked.
              </p>
            </div>
          </div>

          <form onSubmit={handleAddOption} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-[#F7F7F7] p-4 sm:grid-cols-3">
            <FormField id="opt-name" label="Option Name">
              <TextInput
                id="opt-name"
                value={optName}
                onChange={(e) => setOptName(e.target.value)}
                placeholder="e.g., Size or Storage"
              />
            </FormField>
            <FormField id="opt-values" label="Values (comma-separated)">
              <TextInput
                id="opt-values"
                value={optValues}
                onChange={(e) => setOptValues(e.target.value)}
                placeholder="e.g., S, M, L, XL"
              />
            </FormField>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={addingOpt}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#222222] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Option
              </button>
            </div>
          </form>

          {options.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {options.map((opt) => (
                <div key={opt.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-[#222222]">{opt.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteProductOption(opt.id);
                        loadData();
                      }}
                      className="text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {(opt.values || []).map((v) => v.value).join(', ')}
                  </p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddVariant} className="space-y-4 rounded-lg border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-[#222222]">Add Variant</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {options.map((opt) => (
                <FormField key={opt.id} id={`var-opt-${opt.id}`} label={opt.name} required>
                  <SelectInput
                    id={`var-opt-${opt.id}`}
                    value={varForm.selectedValues[opt.id]?.valueId || ''}
                    onChange={(e) => {
                      const valObj = (opt.values || []).find((v) => v.id === e.target.value);
                      setVarForm((vf) => ({
                        ...vf,
                        selectedValues: {
                          ...vf.selectedValues,
                          [opt.id]: valObj
                            ? { optionName: opt.name, valueId: valObj.id, value: valObj.value }
                            : null,
                        },
                      }));
                    }}
                  >
                    <option value="">Choose {opt.name}...</option>
                    {(opt.values || []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.value}
                      </option>
                    ))}
                  </SelectInput>
                </FormField>
              ))}

              <FormField id="var-sku" label="Variant SKU" required>
                <TextInput
                  id="var-sku"
                  value={varForm.sku}
                  onChange={(e) => setVarForm((vf) => ({ ...vf, sku: e.target.value }))}
                  placeholder={`${form.sku}-V1`}
                />
              </FormField>
              <FormField id="var-title" label="Variant Title (Auto if blank)">
                <TextInput
                  id="var-title"
                  value={varForm.title}
                  onChange={(e) => setVarForm((vf) => ({ ...vf, title: e.target.value }))}
                />
              </FormField>
              <FormField id="var-mrp" label="MRP (INR)">
                <TextInput
                  id="var-mrp"
                  type="number"
                  step="0.01"
                  min="0"
                  value={varForm.mrp}
                  onChange={(e) => setVarForm((vf) => ({ ...vf, mrp: e.target.value }))}
                />
              </FormField>
              <FormField id="var-sp" label="Selling Price (INR)" required>
                <TextInput
                  id="var-sp"
                  type="number"
                  step="0.01"
                  min="0"
                  value={varForm.selling_price}
                  onChange={(e) => setVarForm((vf) => ({ ...vf, selling_price: e.target.value }))}
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={addingVar}
                className="rounded-lg bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
              >
                {addingVar ? 'Adding...' : 'Add Variant'}
              </button>
            </div>
          </form>

          {variants.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Variant</th>
                    <th className="px-3 py-2.5">SKU</th>
                    <th className="px-3 py-2.5">MRP</th>
                    <th className="px-3 py-2.5">Selling Price</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {variants.map((v) => (
                    <tr key={v.id}>
                      <td className="px-3 py-2.5 font-medium text-[#222222]">{v.title}</td>
                      <td className="px-3 py-2.5 text-slate-500">{v.sku}</td>
                      <td className="px-3 py-2.5">{formatINR(v.mrp)}</td>
                      <td className="px-3 py-2.5 font-semibold text-[#222222]">{formatINR(v.selling_price)}</td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteProductVariant(v, adminProfile);
                            toast.success('Variant deleted');
                            loadData();
                          }}
                          className="inline-flex items-center gap-1 text-red-600 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
