"use client";

import { Search, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { Brand, FacetBrand, FacetValue } from "@/lib/devices";
import type { CapacityRange, CategoryOption, PowerRange, SortOrder } from "@/lib/deviceQuery";

interface ProductControlsBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  categories: CategoryOption[];
  activeCategory: string;
  onCategoryChange: (id: string) => void;
  brands: FacetBrand[];
  allBrands?: Brand[];
  activeBrand: string;
  onBrandChange: (id: string) => void;
  types: FacetValue[];
  activeType: string;
  onTypeChange: (value: string) => void;
  phases: FacetValue[];
  activePhase: string;
  onPhaseChange: (value: string) => void;
  power: PowerRange;
  onPowerChange: (value: PowerRange) => void;
  capacity: CapacityRange;
  onCapacityChange: (value: CapacityRange) => void;
  sort: SortOrder;
  onSortChange: (sort: SortOrder) => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

const CAPACITY_OPTIONS: { value: Exclude<CapacityRange, "">; label: string }[] = [
  { value: "0-10", label: "≤ 10 kWh" },
  { value: "10-15", label: "10–15 kWh" },
  { value: "15-", label: "> 15 kWh" },
];

const POWER_OPTIONS: { value: Exclude<PowerRange, "">; label: string }[] = [
  { value: "0-5", label: "≤ 5 kW" },
  { value: "5-10", label: "5–10 kW" },
  { value: "10-20", label: "10–20 kW" },
  { value: "20-50", label: "20–50 kW" },
  { value: "50-", label: "> 50 kW" },
];

export default function ProductControlsBar({
  query,
  onQueryChange,
  categories,
  activeCategory,
  onCategoryChange,
  brands,
  allBrands,
  activeBrand,
  onBrandChange,
  types,
  activeType,
  onTypeChange,
  phases,
  activePhase,
  onPhaseChange,
  power,
  onPowerChange,
  capacity,
  onCapacityChange,
  sort,
  onSortChange,
  hasActiveFilters,
  onResetFilters,
}: ProductControlsBarProps) {
  const { lang } = useI18n();

  const chipClass = (active: boolean) =>
    `px-4 py-1.5 rounded-full text-[13px] font-bold transition-colors cursor-pointer ${
      active
        ? "bg-green-600 text-white shadow-sm"
        : "bg-stone-100 text-stone-600 hover:text-green-700"
    }`;

  const selectCls =
    "bg-stone-100 border border-stone-200 rounded-full px-3.5 py-2 text-[13px] font-semibold text-stone-700 focus:bg-white focus:border-green-600 focus:outline-none cursor-pointer";

  return (
    <div className="bg-white border border-stone-200/70 rounded-2xl p-3.5 mb-6 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
                ? "Tìm theo tên, hãng hoặc mô tả..."
                : "Search by name, brand or description..."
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
            className={selectCls}
          >
            <option value="newest">{lang === "vi" ? "Mới nhất" : "Newest"}</option>
            <option value="price_asc">{lang === "vi" ? "Giá: Thấp → Cao" : "Price: Low → High"}</option>
            <option value="price_desc">{lang === "vi" ? "Giá: Cao → Thấp" : "Price: High → Low"}</option>
            <option value="power_asc">{lang === "vi" ? "Công suất ↑" : "Power ↑"}</option>
            <option value="power_desc">{lang === "vi" ? "Công suất ↓" : "Power ↓"}</option>
            <option value="capacity_asc">{lang === "vi" ? "Dung lượng pin ↑" : "Battery capacity ↑"}</option>
            <option value="capacity_desc">{lang === "vi" ? "Dung lượng pin ↓" : "Battery capacity ↓"}</option>
            <option value="name_asc">{lang === "vi" ? "Tên: A → Z" : "Name: A → Z"}</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-stone-100">
        <select
          value={activeBrand}
          onChange={(e) => onBrandChange(e.target.value)}
          aria-label={lang === "vi" ? "Lọc theo hãng" : "Filter by brand"}
          className={selectCls}
        >
          <option value="">{lang === "vi" ? "Tất cả hãng" : "All brands"}</option>
          {activeBrand && !brands.some((b) => b._id === activeBrand) && (
            <option value={activeBrand}>
              {allBrands?.find((b) => b._id === activeBrand)?.name ??
                (lang === "vi" ? "Hãng đang chọn" : "Selected brand")}
            </option>
          )}
          {brands.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.count})
            </option>
          ))}
        </select>

        <select
          value={activeType}
          onChange={(e) => onTypeChange(e.target.value)}
          aria-label={lang === "vi" ? "Lọc theo loại inverter" : "Filter by type"}
          className={selectCls}
        >
          <option value="">{lang === "vi" ? "Tất cả loại" : "All types"}</option>
          {activeType && !types.some((t) => t.value === activeType) && (
            <option value={activeType}>{activeType}</option>
          )}
          {types.map((t) => (
            <option key={t.value} value={t.value}>
              {t.value} ({t.count})
            </option>
          ))}
        </select>

        <select
          value={activePhase}
          onChange={(e) => onPhaseChange(e.target.value)}
          aria-label={lang === "vi" ? "Lọc theo số pha" : "Filter by phase"}
          className={selectCls}
        >
          <option value="">{lang === "vi" ? "Tất cả pha" : "All phases"}</option>
          {activePhase && !phases.some((p) => p.value === activePhase) && (
            <option value={activePhase}>{activePhase}</option>
          )}
          {phases.map((p) => (
            <option key={p.value} value={p.value}>
              {p.value} ({p.count})
            </option>
          ))}
        </select>

        <select
          value={power}
          onChange={(e) => onPowerChange(e.target.value as PowerRange)}
          aria-label={lang === "vi" ? "Lọc theo công suất" : "Filter by power"}
          className={selectCls}
        >
          <option value="">{lang === "vi" ? "Tất cả công suất" : "All power"}</option>
          {POWER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <select
          value={capacity}
          onChange={(e) => onCapacityChange(e.target.value as CapacityRange)}
          aria-label={lang === "vi" ? "Lọc theo dung lượng pin" : "Filter by battery capacity"}
          className={selectCls}
        >
          <option value="">{lang === "vi" ? "Tất cả dung lượng pin" : "All battery capacities"}</option>
          {CAPACITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {hasActiveFilters && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="ml-auto text-[12px] font-bold text-stone-500 hover:text-green-700 px-3 py-1.5 rounded-full hover:bg-stone-100 transition-colors cursor-pointer"
          >
            {lang === "vi" ? "Đặt lại" : "Reset"}
          </button>
        )}
      </div>
    </div>
  );
}
