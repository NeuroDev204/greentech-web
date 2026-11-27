"use client";

import { Search, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { CategoryOption, SortOrder } from "@/lib/deviceQuery";

interface ProductControlsBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  categories: CategoryOption[];
  activeCategory: string;
  onCategoryChange: (id: string) => void;
  sort: SortOrder;
  onSortChange: (sort: SortOrder) => void;
}

export default function ProductControlsBar({
  query,
  onQueryChange,
  categories,
  activeCategory,
  onCategoryChange,
  sort,
  onSortChange,
}: ProductControlsBarProps) {
  const { lang } = useI18n();

  const chipClass = (active: boolean) =>
    `px-4 py-1.5 rounded-full text-[13px] font-bold transition-colors cursor-pointer ${
      active
        ? "bg-green-600 text-white shadow-sm"
        : "bg-stone-100 text-stone-600 hover:text-green-700"
    }`;

  return (
    <div className="bg-white border border-stone-200/70 rounded-2xl p-3.5 mb-6 shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div className="relative flex-1 min-w-[220px] max-w-sm">
        <Search
          size={16}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={
            lang === "vi"
              ? "Tìm theo tên hoặc mô tả sản phẩm..."
              : "Search by name or description..."
          }
          aria-label={lang === "vi" ? "Tìm kiếm sản phẩm" : "Search products"}
          className="w-full pl-9 pr-8 py-2 rounded-full bg-stone-100 border border-stone-200 text-[13px] text-stone-800 placeholder:text-stone-400 focus:bg-white focus:border-green-600 focus:outline-none transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label={lang === "vi" ? "Xoá từ khoá" : "Clear search"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={chipClass(activeCategory === "all")}
          onClick={() => onCategoryChange("all")}
        >
          {lang === "vi" ? "Tất cả" : "All"}
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={chipClass(activeCategory === c.id)}
            onClick={() => onCategoryChange(c.id)}
          >
            {c.name} <span className="opacity-70 font-semibold">({c.count})</span>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 text-[13px] text-stone-500 font-semibold">
        <span>{lang === "vi" ? "Sắp xếp:" : "Sort:"}</span>
        <select
          value={sort}
          onChange={(e) => onSortChange(e.target.value as SortOrder)}
          aria-label={lang === "vi" ? "Sắp xếp sản phẩm" : "Sort products"}
          className="bg-stone-100 border border-stone-200 rounded-full px-3.5 py-2 text-[13px] font-semibold text-stone-700 focus:bg-white focus:border-green-600 focus:outline-none cursor-pointer"
        >
          <option value="newest">{lang === "vi" ? "Mới nhất" : "Newest"}</option>
          <option value="price_asc">{lang === "vi" ? "Giá: Thấp → Cao" : "Price: Low → High"}</option>
          <option value="price_desc">{lang === "vi" ? "Giá: Cao → Thấp" : "Price: High → Low"}</option>
          <option value="name_asc">{lang === "vi" ? "Tên: A → Z" : "Name: A → Z"}</option>
        </select>
      </div>
    </div>
  );
}
