"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileSpreadsheet, Plus, Tags, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Brand, Device, DeviceCategory } from "@/lib/devices";
import { getDeviceCategoryName } from "@/lib/deviceCatalog";
import { DEFAULT_QUERY, DeviceQuery, facetOptions, parseDeviceQuery, toSearchParams } from "@/lib/deviceQuery";
import { useDeviceList } from "@/lib/useDeviceList";
import { reconcileText } from "@/lib/searchBox";
import { lastPageIfPast } from "@/lib/pagination";
import DeviceCard from "@/components/products/DeviceCard";
import DeviceTable from "@/components/products/DeviceTable";
import Pagination from "@/components/products/Pagination";
import ProductControlsBar from "@/components/products/ProductControlsBar";
import DeviceDetailModal from "@/components/products/DeviceDetailModal";
import ContactModal from "@/components/products/ContactModal";
import DeviceFormModal from "@/components/products/DeviceFormModal";
import CategoryManagerModal from "@/components/products/CategoryManagerModal";
import TrashModal from "@/components/products/TrashModal";
import ImportModal from "@/components/products/ImportModal";
import { useAuth } from "@/lib/auth";
import { adminApi, apiRequest } from "@/lib/api";
import { useNotify } from "@/components/ui/NotifyProvider";

const GUEST_PAGE_SIZE = 12;
const ADMIN_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

export default function ProductsPage() {
    // useSearchParams needs a Suspense boundary for the static build.
    return (
        <Suspense fallback={<div className="bg-[#f6f3ea] min-h-screen" />}>
            <ProductsContent />
        </Suspense>
    );
}

function ProductsContent() {
    const { lang } = useI18n();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const { admin } = useAuth();
    const notify = useNotify();

    const query = useMemo(() => parseDeviceQuery(new URLSearchParams(searchParams.toString())), [searchParams]);
    const queryRef = useRef(query);
    queryRef.current = query;
    const isAdmin = Boolean(admin);
    const pageSize = isAdmin ? ADMIN_PAGE_SIZE : GUEST_PAGE_SIZE;
    const { data, loading, error, reload } = useDeviceList(query, pageSize, lang, isAdmin);

    const [categories, setCategories] = useState<DeviceCategory[]>([]);
    const [categoriesLoaded, setCategoriesLoaded] = useState(false);
    const [brands, setBrands] = useState<Brand[]>([]);
    const [text, setText] = useState(query.q);
    const textRef = useRef(text);
    textRef.current = text;
    const pendingQ = useRef<string[]>([]); // search values pushed into the URL that have not come back yet
    const [selected, setSelected] = useState<Device | null>(null);
    const [contactOpen, setContactOpen] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<Device | null>(null);
    const [catOpen, setCatOpen] = useState(false);
    const [trashOpen, setTrashOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);

    const loadCategories = useCallback(async () => {
        try {
            setCategories(await adminApi<DeviceCategory[]>("/device-categories" + (isAdmin ? "?admin=1" : "")));
        } catch (err) {
            // Not fatal: the list shows its own error box with a Retry button. warn (not error) so the
            // Next dev overlay does not pop up just because the API is not running.
            console.warn("Could not load categories:", err);
        } finally {
            setCategoriesLoaded(true);
        }
    }, [isAdmin]);
    const loadBrands = useCallback(async () => {
        try {
            setBrands(await adminApi<Brand[]>("/brands" + (isAdmin ? "?admin=1" : "")));
        } catch (err) {
            console.warn("Could not load brands:", err);
        }
    }, [isAdmin]);
    useEffect(() => {
        loadCategories();
        loadBrands();
    }, [loadCategories, loadBrands, isAdmin]);

    // Every filter change goes through the URL, so Back and shared links keep working.
    const go = useCallback(
        (next: DeviceQuery) => {
            const s = toSearchParams(next);
            router.replace(s ? pathname + "?" + s : pathname, { scroll: false });
        },
        [router, pathname]
    );
    const update = useCallback(
        (patch: Partial<DeviceQuery>) => go({ ...queryRef.current, page: 1, ...patch }),
        [go]
    );

    // Typing is debounced into the URL; the URL (e.g. after Back) flows back into the box.
    useEffect(() => {
        if (text.trim() === queryRef.current.q) return;
        const timer = setTimeout(() => {
            const next = text.trim().slice(0, 100);
            pendingQ.current.push(next);
            update({ q: next });
        }, SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [text, update]);
    useEffect(() => {
        const r = reconcileText(textRef.current, query.q, pendingQ.current);
        pendingQ.current = r.pending;
        if (r.text !== textRef.current) setText(r.text);
    }, [query.q]);

    // ?page=999 (or a page that vanished after deleting items) lands on the last page instead of a blank one.
    useEffect(() => {
        const last = data ? lastPageIfPast(query.page, data.totalPages) : null;
        if (last !== null) update({ page: last });
    }, [data, query.page, update]);
    // A category whose last device is gone no longer has a chip: fall back to "all".
    useEffect(() => {
        if (data && !loading && query.category && !query.q && !data.facets.categories.some((c) => c._id === query.category)) {
            update({ category: "" });
        }
    }, [data, loading, query.category, query.q, update]);

    // Signing out (or a 401) closes every admin modal and clears admin messages.
    useEffect(() => {
        if (!admin) {
            setFormOpen(false);
            setCatOpen(false);
            setTrashOpen(false);
            setImportOpen(false);
        }
    }, [admin]);

    const refresh = useCallback(() => {
        reload();
        loadCategories();
        loadBrands();
    }, [reload, loadCategories, loadBrands]);

    const handleBrandCreated = useCallback((brand: Brand) => {
        setBrands((prev) => (prev.some((b) => b._id === brand._id) ? prev : [...prev, brand].sort((a, b) => a.name.localeCompare(b.name))));
    }, []);

    const openAdd = () => {
        setEditing(null);
        setFormOpen(true);
    };
    const openEdit = useCallback((d: Device) => {
        setEditing(d);
        setFormOpen(true);
    }, []);
    const closeForm = useCallback(() => setFormOpen(false), []);
    const closeCats = useCallback(() => setCatOpen(false), []);
    const afterSave = useCallback(() => {
        setFormOpen(false);
        refresh();
    }, [refresh]);

    const deleteDevice = useCallback(
        async (d: Device) => {
            const label = lang === "vi" ? d.nameVi : d.nameEn || d.nameVi;
            const ask =
                lang === "vi"
                    ? "Chuyển thiết bị \"" + label + "\" vào thùng rác? Bạn có thể khôi phục trong Thùng rác."
                    : "Move device \"" + label + "\" to the trash? You can restore it from the Trash.";
            if (!confirm(ask)) return;
            try {
                await apiRequest("/devices/" + d._id, { method: "DELETE" });
                if (selected?._id === d._id) setSelected(null);
                notify.success(lang === "vi" ? "Đã chuyển vào thùng rác." : "Moved to trash.");
                refresh();
            } catch (err) {
                notify.error(err);
            }
        },
        [lang, refresh, selected, notify]
    );

    const categoryOptions = useMemo(() => facetOptions(data?.facets.categories ?? [], lang), [data, lang]);
    const closeDetail = useCallback(() => setSelected(null), []);
    const closeContact = useCallback(() => setContactOpen(false), []);
    const openContact = useCallback(() => setContactOpen(true), []);

    const filtered =
        query.q !== "" ||
        query.category !== "" ||
        query.brand !== "" ||
        query.type !== "" ||
        query.phase !== "" ||
        query.power !== "";
    const items = data?.items ?? [];

    return (
        <div className="bg-[#f6f3ea] min-h-screen">
            <div className="py-12 px-6 lg:px-8 max-w-7xl mx-auto w-full">
                {admin ? (
                    <div className="mb-6 space-y-3">
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <div>
                                <h1 className="text-[30px] sm:text-[36px] font-black text-stone-800 tracking-tight">
                                    {lang === "vi" ? "Quản lý sản phẩm" : "Manage products"}
                                </h1>
                                <p className="text-[14px] text-stone-500 mt-1">
                                    {lang === "vi"
                                        ? "Danh sách sản phẩm dành cho quản trị viên — xem trước, sửa và xoá nhanh."
                                        : "Admin product table — preview, edit, and delete devices."}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <button
                                    type="button"
                                    onClick={openAdd}
                                    disabled={categories.length === 0}
                                    className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13px] font-bold px-5 py-2.5 rounded-full cursor-pointer transition-colors shadow-sm"
                                >
                                    <Plus size={16} />
                                    {lang === "vi" ? "Thêm thiết bị" : "Add device"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setImportOpen(true)}
                                    className="inline-flex items-center gap-2 bg-white text-stone-700 hover:text-green-700 text-[13px] font-bold px-5 py-2.5 rounded-full border border-stone-200 shadow-sm cursor-pointer transition-colors"
                                >
                                    <FileSpreadsheet size={16} />
                                    {lang === "vi" ? "Nhập Excel" : "Import Excel"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCatOpen(true)}
                                    className="inline-flex items-center gap-2 bg-white text-stone-700 hover:text-green-700 text-[13px] font-bold px-5 py-2.5 rounded-full border border-stone-200 shadow-sm cursor-pointer transition-colors"
                                >
                                    <Tags size={16} />
                                    {lang === "vi" ? "Quản lý danh mục" : "Manage categories"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTrashOpen(true)}
                                    className="inline-flex items-center gap-2 bg-white text-stone-700 hover:text-red-600 text-[13px] font-bold px-5 py-2.5 rounded-full border border-stone-200 shadow-sm cursor-pointer transition-colors"
                                >
                                    <Trash2 size={16} />
                                    {lang === "vi" ? "Thùng rác" : "Trash"}
                                </button>
                            </div>
                        </div>
                        {categories.length === 0 && categoriesLoaded && (
                            <p className="text-xs text-amber-700">
                                {lang === "vi"
                                    ? "Hãy tạo ít nhất một danh mục trước khi thêm thiết bị."
                                    : "Create at least one category before adding devices."}
                            </p>
                        )}
                    </div>
                ) : (
                    <h1 className="text-[36px] sm:text-[48px] font-black text-stone-800 tracking-tight text-center mb-8">
                        {lang === "vi" ? "Sản phẩm" : "Products"}
                    </h1>
                )}

                {!data && loading ? (
                    admin ? (
                        <div className="h-72 bg-stone-200 animate-pulse rounded-3xl" />
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                            {[1, 2, 3].map((n) => (
                                <div key={n} className="h-80 bg-stone-200 animate-pulse rounded-[2rem]" />
                            ))}
                        </div>
                    )
                ) : !data && error ? (
                    <div className="text-center py-16">
                        <p className="text-stone-600 mb-4">
                            {lang === "vi"
                                ? "Không tải được danh sách thiết bị. Vui lòng thử lại."
                                : "Could not load the device list. Please try again."}
                        </p>
                        <button
                            type="button"
                            onClick={reload}
                            className="inline-flex items-center justify-center bg-green-600 hover:bg-green-700 text-white text-[13px] font-bold px-5 py-2 rounded-full transition-colors cursor-pointer"
                        >
                            {lang === "vi" ? "Thử lại" : "Retry"}
                        </button>
                    </div>
                ) : data && data.total === 0 && !filtered ? (
                    <p className="text-center text-stone-600 py-16">
                        {lang === "vi" ? "Chưa có thiết bị nào." : "No devices yet."}
                    </p>
                ) : (
                    <>
                        <ProductControlsBar
                            query={text}
                            onQueryChange={setText}
                            categories={categoryOptions}
                            activeCategory={query.category || "all"}
                            onCategoryChange={(id) => update({ category: id === "all" ? "" : id })}
                            brands={data?.facets.brands ?? []}
                            allBrands={brands}
                            activeBrand={query.brand}
                            onBrandChange={(brand) => update({ brand })}
                            types={data?.facets.types ?? []}
                            activeType={query.type}
                            onTypeChange={(type) => update({ type })}
                            phases={data?.facets.phases ?? []}
                            activePhase={query.phase}
                            onPhaseChange={(phase) => update({ phase })}
                            power={query.power}
                            onPowerChange={(power) => update({ power })}
                            sort={query.sort}
                            onSortChange={(sort) => update({ sort })}
                            hasActiveFilters={filtered || query.sort !== DEFAULT_QUERY.sort}
                            onResetFilters={() => {
                                setText("");
                                go(DEFAULT_QUERY);
                            }}
                        />

                        {error && (
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
                                <span>
                                    {lang === "vi"
                                        ? "Không cập nhật được danh sách, đang hiển thị dữ liệu cũ."
                                        : "Could not refresh the list; showing the previous results."}
                                </span>
                                <button type="button" onClick={reload} className="font-bold underline cursor-pointer">
                                    {lang === "vi" ? "Thử lại" : "Retry"}
                                </button>
                            </div>
                        )}

                        {data && data.total === 0 ? (
                            <div className="bg-white rounded-3xl border border-stone-200/80 py-16 px-6 text-center shadow-sm">
                                <p className="text-stone-600 mb-4">
                                    {lang === "vi" ? "Không tìm thấy sản phẩm phù hợp." : "No matching products found."}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setText("");
                                        go(DEFAULT_QUERY);
                                    }}
                                    className="inline-flex items-center justify-center bg-green-600 hover:bg-green-700 text-white text-[13px] font-bold px-5 py-2 rounded-full transition-colors cursor-pointer"
                                >
                                    {lang === "vi" ? "Đặt lại bộ lọc" : "Reset filters"}
                                </button>
                            </div>
                        ) : (
                            <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={loading}>
                                {admin ? (
                                    <DeviceTable
                                        devices={items}
                                        startIndex={((data?.page ?? 1) - 1) * pageSize}
                                        onPreview={setSelected}
                                        onEdit={openEdit}
                                        onDelete={deleteDevice}
                                    />
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                        {items.map((d) => (
                                            <DeviceCard
                                                key={d._id}
                                                device={d}
                                                categoryLabel={getDeviceCategoryName(d, lang)}
                                                onOpen={setSelected}
                                                onContact={openContact}
                                            />
                                        ))}
                                    </div>
                                )}
                                {data && (
                                    <Pagination
                                        page={data.page}
                                        totalPages={data.totalPages}
                                        total={data.total}
                                        pageSize={data.pageSize}
                                        onPage={(page) => update({ page })}
                                    />
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>
            <DeviceDetailModal
                device={selected}
                onClose={closeDetail}
                onContact={openContact}
                active={!contactOpen}
            />
            <ContactModal open={contactOpen} onClose={closeContact} />
            {admin && (
                <>
                    <DeviceFormModal
                        open={formOpen}
                        device={editing}
                        categories={categories}
                        brands={brands}
                        onBrandCreated={handleBrandCreated}
                        onClose={closeForm}
                        onSaved={afterSave}
                        onRetranslated={refresh}
                    />
                    <CategoryManagerModal
                        open={catOpen}
                        categories={categories}
                        onClose={closeCats}
                        onChanged={refresh}
                    />
                    <ImportModal
                        open={importOpen}
                        onClose={() => setImportOpen(false)}
                        onImported={refresh}
                    />
                    <TrashModal open={trashOpen} onClose={() => setTrashOpen(false)} onChanged={refresh} />
                </>
            )}
        </div>
    );
}
