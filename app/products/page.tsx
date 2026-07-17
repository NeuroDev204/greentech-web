"use client";

import { useEffect, useState, useMemo } from "react";
import Image from "next/image";
import { useI18n } from "@/lib/i18n";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import ProductModal, { type Product } from "@/components/services/ProductModal";
import { tagLabel } from "@/lib/tags";

interface RawProduct {
    abbr: string;
    nameVi: string;
    nameEn: string;
    descriptionVi: string;
    descriptionEn: string;
    imgSrc: string;
    gallery?: string[];
    tags?: string[];
    badge?: string;
    category: "removal" | "coating";
    featured?: boolean;
}

interface WebProduct extends Product {
    category: "removal" | "coating";
}

export default function ProductsPage() {
    const { t, lang } = useI18n();
    const [rawProducts, setRawProducts] = useState<RawProduct[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeAbbr, setActiveAbbr] = useState<string | null>(null);

    useEffect(() => {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
        fetch(`${apiUrl}/products`)
            .then((res) => res.json())
            .then((data) => {
                if (data.success) {
                    setRawProducts(data.data);
                }
            })
            .catch((err) => console.error(err))
            .finally(() => setLoading(false));
    }, []);

    const products = useMemo<WebProduct[]>(() => {
        return rawProducts.map((p) => ({
            abbr: p.abbr,
            nameKey: lang === "vi" ? p.nameVi : p.nameEn,
            descKey: lang === "vi" ? p.descriptionVi : p.descriptionEn,
            tags: p.tags || [],
            badge: p.badge || "",
            imgSrc: p.imgSrc,
            gallery: p.gallery || [],
            featured: p.featured,
            category: p.category,
        }));
    }, [rawProducts, lang]);

    const activeProduct = products.find((p) => p.abbr === activeAbbr) || null;

    const removals = products.filter((p) => p.category === "removal");
    const coatings = products.filter((p) => p.category === "coating");

    return (
        <div className="bg-[#f6f3ea] min-h-screen flex flex-col justify-between">
            <Navbar />
            <main className="flex-1 py-16 px-6 lg:px-8 max-w-7xl mx-auto w-full">
                <h2 className="text-[36px] sm:text-[48px] font-black text-stone-800 tracking-tight text-center mb-12">
                    {lang === "vi" ? "Sản phẩm của chúng tôi" : "Our Products"}
                </h2>

                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        {[1, 2, 3].map((n) => (
                            <div key={n} className="h-80 bg-stone-200 animate-pulse rounded-[2rem]" />
                        ))}
                    </div>
                ) : (
                    <>
                        {/* Removals */}
                        <div className="mb-12">
                            <h3 className="text-xl font-bold mb-6 text-stone-700">
                                {lang === "vi" ? "Chất tẩy rửa & xử lý" : "Removal Agents"}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                {removals.map((p) => (
                                    <ProductCard key={p.abbr} product={p} onOpen={setActiveAbbr} />
                                ))}
                            </div>
                        </div>

                        {/* Coatings */}
                        <div>
                            <h3 className="text-xl font-bold mb-6 text-stone-700">
                                {lang === "vi" ? "Lớp phủ bảo vệ" : "Protective Coatings"}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                {coatings.map((p) => (
                                    <ProductCard key={p.abbr} product={p} onOpen={setActiveAbbr} />
                                ))}
                            </div>
                        </div>
                    </>
                )}
            </main>
            <Footer />
            <ProductModal product={activeProduct} onClose={() => setActiveAbbr(null)} />
        </div>
    );
}

function ProductCard({ product, onOpen }: { product: Product; onOpen: (abbr: string) => void }) {
    const { tags, badge, imgSrc, featured } = product;

    return (
        <button
            onClick={() => onOpen(product.abbr)}
            className={`group flex flex-col text-left rounded-[2rem] overflow-hidden bg-white hover:-translate-y-1.5 transition-all p-6 relative cursor-pointer shadow-sm ${
                featured ? "ring-2 ring-green-500" : ""
            }`}
        >
            {badge && (
                <span className="absolute top-3 right-3 bg-green-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full z-20">
                    {badge}
                </span>
            )}
            <div className="relative h-48 w-full mb-4 bg-stone-100 rounded-2xl overflow-hidden flex items-center justify-center">
                <Image src={imgSrc} alt={product.nameKey} fill className="object-contain p-2" sizes="250px" />
            </div>
            <span className="text-[10px] font-bold text-green-600 mb-1">{product.abbr}</span>
            <h4 className="text-[16px] font-bold text-stone-800 mb-2">{product.nameKey}</h4>
            <p className="text-[13px] text-stone-500 line-clamp-2 mb-4">{product.descKey}</p>
        </button>
    );
}
