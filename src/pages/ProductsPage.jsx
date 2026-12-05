import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Package, Plus, Trash2 } from 'lucide-react';
import {
  deleteProduct,
  listActiveBrands,
  listAllCategories,
  listProducts,
  updateProductStatus,
} from '../services/catalogService';
import { getPublicProductImageUrl } from '../lib/supabase';
import { ENTITY_STATUSES } from '../lib/constants';
import { formatINR } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

export function ProductsPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    Promise.all([listActiveBrands(), listAllCategories()])
      .then(([b, c]) => {
        setBrands(b);
        setCategories(c);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listProducts({
        search,
        status: statusFilter,
        brandId: brandFilter,
        categoryId: categoryFilter,
        sortBy,
        sortDir,
        page,
        pageSize: 20,
      });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, brandFilter, categoryFilter, sortBy, sortDir, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const handleTogglePublish = async (row) => {
    const nextStatus = row.status === 'active' ? 'draft' : 'active';
    try {
      await updateProductStatus(row, nextStatus, adminProfile);
      toast.success(
        nextStatus === 'active' ? 'Product published' : 'Product unpublished',
        `${row.name} is now ${nextStatus}.`
      );
      load();
    } catch (err) {
      toast.error('Failed to update status', err?.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget, adminProfile);
      toast.success('Product deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(
        'Cannot delete product',
        err?.message?.includes('foreign key')
          ? 'This product is referenced by historical records. Archive it instead.'
          : err?.message || 'Delete failed.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Products"
        description="Manage catalogue listings, variants, images, and publication statuses."
        breadcrumbs={[{ label: 'Catalogue' }, { label: 'Products' }]}
        actions={
          <Link
            to="/admin/products/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Product
          </Link>
        }
      />

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by product name, SKU, or slug..."
        onReset={() => {
          setSearch('');
          setStatusFilter('');
          setBrandFilter('');
          setCategoryFilter('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {ENTITY_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by brand"
          value={brandFilter}
          onChange={(e) => {
            setBrandFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </SearchFilterBar>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable
          rows={rows}
          sortBy={sortBy}
          sortDir={sortDir}
          onSort={handleSort}
          page={page}
          pageSize={20}
          totalCount={totalCount}
          onPageChange={setPage}
          emptyState={
            <EmptyState
              icon={Package}
              title="No products in catalogue yet"
              description="Add your first brand and create a product to start building the Yuva Mart catalogue."
              action={
                <Link
                  to="/admin/products/new"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Product
                </Link>
              }
            />
          }
          columns={[
            {
              key: 'name',
              header: 'Product',
              sortKey: 'name',
              render: (row) => {
                const primary = row.images?.find((i) => i.is_primary) || row.images?.[0];
                const imgUrl = getPublicProductImageUrl(primary?.storage_path);
                return (
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-[#F7F7F7]">
                      {imgUrl ? (
                        <img src={imgUrl} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <Package className="h-5 w-5 text-slate-400" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link
                        to={`/admin/products/${row.id}`}
                        className="font-semibold text-[#222222] hover:text-[#FF6500]"
                      >
                        {row.name}
                      </Link>
                      <p className="text-xs text-slate-500">SKU: {row.sku}</p>
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'brand',
              header: 'Brand / Category',
              render: (row) => (
                <div className="text-xs">
                  <p className="font-medium text-[#222222]">{row.brand?.name || '—'}</p>
                  <p className="text-slate-500">{row.category?.name || '—'}</p>
                </div>
              ),
            },
            {
              key: 'selling_price',
              header: 'Selling Price',
              sortKey: 'selling_price',
              render: (row) => {
                if (row.has_variants && row.variants?.length > 0) {
                  const prices = row.variants.map((v) => Number(v.selling_price));
                  const min = Math.min(...prices);
                  const max = Math.max(...prices);
                  return (
                    <div className="text-xs">
                      <p className="font-semibold text-[#222222]">
                        {min === max ? formatINR(min) : `${formatINR(min)} – ${formatINR(max)}`}
                      </p>
                      <p className="text-slate-500">{row.variants.length} variants</p>
                    </div>
                  );
                }
                return (
                  <span className="font-semibold text-[#222222]">
                    {formatINR(row.selling_price)}
                  </span>
                );
              },
            },
            {
              key: 'status',
              header: 'Status',
              sortKey: 'status',
              render: (row) => <StatusBadge status={row.status} />,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(row)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                      row.status === 'active'
                        ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    {row.status === 'active' ? 'Unpublish' : 'Publish'}
                  </button>
                  <Link
                    to={`/admin/products/${row.id}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                  >
                    <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(row)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        loading={deleting}
        title="Delete Product"
        message={`Delete "${deleteTarget?.name}" (${deleteTarget?.sku})? Associated images will also be removed from Storage.`}
        confirmLabel="Delete Product"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
