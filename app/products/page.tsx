"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { API_BASE_URL, Device, DeviceCategory } from "@/lib/devices";
import DeviceCard from "@/components/products/DeviceCard";
import DeviceDetailModal from "@/components/products/DeviceDetailModal";
import ContactModal from "@/components/products/ContactModal";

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
                                        <DeviceCard key={d._id} device={d} onOpen={setSelected} onContact={openContact} />
                                    ))}
                                </div>
                            </section>
                        ))}
                    </>
                )}
            </div>
            <DeviceDetailModal device={selected} onClose={closeDetail} onContact={openContact} active={!contactOpen} />
            <ContactModal open={contactOpen} onClose={closeContact} />
        </div>
    );
}
