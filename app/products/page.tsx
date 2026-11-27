"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Tags } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { API_BASE_URL, Device, DeviceCategory } from "@/lib/devices";
import DeviceCard from "@/components/products/DeviceCard";
import DeviceDetailModal from "@/components/products/DeviceDetailModal";
import ContactModal from "@/components/products/ContactModal";
import DeviceFormModal from "@/components/products/DeviceFormModal";
import CategoryManagerModal from "@/components/products/CategoryManagerModal";
import { ErrorBox } from "@/components/products/adminUi";
import { useAuth } from "@/lib/auth";
import { ApiError, SESSION_MSG, adminApi } from "@/lib/adminApi";

const OTHER_ID = "__other__";

async function fetchList<T>(path: string): Promise<T[]> {
    const res = await fetch(`${API_BASE_URL}${path}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json || json.success === false) throw new Error(json?.message || "request failed");
    return (json.data ?? []) as T[];
}

export default function ProductsPage() {
    const { lang } = useI18n();
    const [categories, setCategories] = useState<DeviceCategory[]>([]);
    const [devices, setDevices] = useState<Device[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [filter, setFilter] = useState<string>("all");
    const [selected, setSelected] = useState<Device | null>(null);
    const [contactOpen, setContactOpen] = useState(false);
    const { admin, expire } = useAuth();
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<Device | null>(null);
    const [catOpen, setCatOpen] = useState(false);
    const [adminError, setAdminError] = useState("");

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            fetchList<DeviceCategory>("/device-categories"),
            fetchList<Device>("/devices"),
        ])
            .then(([cats, devs]) => {
                if (cancelled) return;
                setCategories(cats);
                setDevices(devs);
            })
            .catch((err) => {
                console.error(err);
                if (!cancelled) setError(true);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const reload = useCallback(async () => {
        try {
            const [cats, devs] = await Promise.all([
                fetchList<DeviceCategory>("/device-categories"),
                fetchList<Device>("/devices"),
            ]);
            setCategories(cats);
            setDevices(devs);
            setError(false);
        } catch (err) {
            console.error(err);
        }
    }, []);

    // Signing out (or a 401) closes every admin modal and clears admin messages.
    useEffect(() => {
        if (!admin) {
            setFormOpen(false);
            setCatOpen(false);
        }
    }, [admin]);

    const handleUnauthorized = useCallback(() => {
        expire();
        setAdminError(SESSION_MSG);
    }, [expire]);

    const openAdd = () => {
        setAdminError("");
        setEditing(null);
        setFormOpen(true);
    };
    const openEdit = useCallback((d: Device) => {
        setAdminError("");
        setEditing(d);
        setFormOpen(true);
    }, []);
    const closeForm = useCallback(() => setFormOpen(false), []);
    const closeCats = useCallback(() => setCatOpen(false), []);
    const afterSave = useCallback(() => {
        setFormOpen(false);
        reload();
    }, [reload]);

    const deleteDevice = useCallback(
        async (d: Device) => {
            const label = lang === "vi" ? d.nameVi : d.nameEn || d.nameVi;
            if (!confirm(lang === "vi" ? `Xóa thiết bị "${label}"?` : `Delete device "${label}"?`)) return;
            setAdminError("");
            try {
                await adminApi(`/devices/${d._id}`, { method: "DELETE" });
                if (selected?._id === d._id) setSelected(null);
                await reload();
            } catch (err) {
                if (err instanceof ApiError && err.status === 401) handleUnauthorized();
                else setAdminError(err instanceof Error ? err.message : "Error");
            }
        },
        [lang, reload, selected, handleUnauthorized]
    );

    const catName = useCallback(
        (c: DeviceCategory) => (lang === "vi" ? c.nameVi : c.nameEn),
        [lang]
    );

    const groups = useMemo(() => {
        const result: { id: string; name: string; items: Device[] }[] = [];
        for (const c of categories) {
            const items = devices.filter((d) => d.category?._id === c._id);
            if (items.length) result.push({ id: c._id, name: catName(c), items });
        }
        const known = new Set(categories.map((c) => c._id));
        const others = devices.filter((d) => !d.category || !known.has(d.category._id));
        if (others.length) {
            result.push({ id: OTHER_ID, name: lang === "vi" ? "Khác" : "Other", items: others });
        }
        return result;
    }, [categories, devices, lang, catName]);

    // A refetch (e.g. after deleting the last device of the filtered category) can remove the
    // selected group; fall back to "all" instead of showing an empty page.
    useEffect(() => {
        if (filter !== "all" && !loading && !groups.some((g) => g.id === filter)) setFilter("all");
    }, [filter, groups, loading]);

    const visibleGroups = filter === "all" ? groups : groups.filter((g) => g.id === filter);
    const closeDetail = useCallback(() => setSelected(null), []);
    const closeContact = useCallback(() => setContactOpen(false), []);
    const openContact = useCallback(() => setContactOpen(true), []);

    const chipClass = (active: boolean) =>
        `px-5 py-2 rounded-full text-[13px] font-bold transition-colors cursor-pointer ${
            active ? "bg-green-600 text-white" : "bg-white text-stone-600 hover:text-green-700 shadow-sm"
        }`;

    return (
        <div className="bg-[#f6f3ea] min-h-screen">
            <div className="py-16 px-6 lg:px-8 max-w-7xl mx-auto w-full">
                <h1 className="text-[36px] sm:text-[48px] font-black text-stone-800 tracking-tight text-center mb-10">
                    {lang === "vi" ? "Sản phẩm" : "Products"}
                </h1>

                {admin && (
                    <div className="mb-8 space-y-4">
                        <div className="flex flex-wrap items-center justify-center gap-3">
                            <button
                                type="button"
                                onClick={openAdd}
                                disabled={categories.length === 0}
                                className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13px] font-bold px-5 py-2.5 rounded-full cursor-pointer transition-colors"
                            >
                                <Plus size={16} />
                                {lang === "vi" ? "Thêm thiết bị" : "Add device"}
                            </button>
                            <button
                                type="button"
                                onClick={() => setCatOpen(true)}
                                className="inline-flex items-center gap-2 bg-white text-stone-700 hover:text-green-700 text-[13px] font-bold px-5 py-2.5 rounded-full shadow-sm cursor-pointer transition-colors"
                            >
                                <Tags size={16} />
                                {lang === "vi" ? "Quản lý danh mục" : "Manage categories"}
                            </button>
                        </div>
                        {categories.length === 0 && !loading && (
                            <p className="text-center text-xs text-amber-700">
                                {lang === "vi"
                                    ? "Hãy tạo ít nhất một danh mục trước khi thêm thiết bị."
                                    : "Create at least one category before adding devices."}
                            </p>
                        )}
                    </div>
                )}
                {adminError && (
                    <div className="mb-8 max-w-xl mx-auto">
                        <ErrorBox message={adminError} />
                    </div>
                )}

                {loading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {[1, 2, 3].map((n) => (
                            <div key={n} className="h-80 bg-stone-200 animate-pulse rounded-[2rem]" />
                        ))}
                    </div>
                ) : error ? (
                    <p className="text-center text-stone-600 py-16">
                        {lang === "vi"
                            ? "Không tải được danh sách thiết bị. Vui lòng thử lại."
                            : "Could not load the device list. Please try again."}
                    </p>
                ) : devices.length === 0 ? (
                    <p className="text-center text-stone-600 py-16">
                        {lang === "vi" ? "Chưa có thiết bị nào." : "No devices yet."}
                    </p>
                ) : (
                    <>
                        <div className="flex flex-wrap justify-center gap-2.5 mb-10">
                            <button className={chipClass(filter === "all")} onClick={() => setFilter("all")}>
                                {lang === "vi" ? "Tất cả" : "All"}
                            </button>
                            {groups.map((g) => (
                                <button key={g.id} className={chipClass(filter === g.id)} onClick={() => setFilter(g.id)}>
                                    {g.name}
                                </button>
                            ))}
                        </div>

                        {visibleGroups.map((g) => (
                            <section key={g.id} className="mb-12">
                                {filter === "all" && (
                                    <h2 className="text-xl font-bold mb-6 text-stone-700">{g.name}</h2>
                                )}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {g.items.map((d) => (
                                        <DeviceCard
                                            key={d._id}
                                            device={d}
                                            onOpen={setSelected}
                                            onContact={openContact}
                                            onEdit={admin ? openEdit : undefined}
                                            onDelete={admin ? deleteDevice : undefined}
                                        />
                                    ))}
                                </div>
                            </section>
                        ))}
                    </>
                )}
            </div>
            <DeviceDetailModal device={selected} onClose={closeDetail} onContact={openContact} active={!contactOpen} />
            <ContactModal open={contactOpen} onClose={closeContact} />
            {admin && (
                <>
                    <DeviceFormModal
                        open={formOpen}
                        device={editing}
                        categories={categories}
                        onClose={closeForm}
                        onSaved={afterSave}
                        onUnauthorized={handleUnauthorized}
                    />
                    <CategoryManagerModal
                        open={catOpen}
                        categories={categories}
                        onClose={closeCats}
                        onChanged={reload}
                        onUnauthorized={handleUnauthorized}
                    />
                </>
            )}
        </div>
    );
}
