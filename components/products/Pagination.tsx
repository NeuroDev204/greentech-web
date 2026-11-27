"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}

/** First, last and the neighbours of the current page, with "…" where numbers are skipped. */
function pageItems(page: number, totalPages: number): (number | "gap")[] {
  const wanted = new Set([1, totalPages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= totalPages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

export default function Pagination({ page, totalPages, total, pageSize, onPage }: PaginationProps) {
  const { lang } = useI18n();
  if (totalPages <= 1) return null;
  const vi = lang === "vi";
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const btn =
    "min-w-9 h-9 px-3 rounded-full text-[13px] font-bold inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <nav aria-label={vi ? "Phân trang" : "Pagination"} className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-stone-500">
        {from}–{to} / {total} {vi ? "kết quả" : "results"}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn + " bg-white border border-stone-200 text-stone-700 hover:text-green-700"} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={15} />
          {vi ? "Trước" : "Prev"}
        </button>
        {pageItems(page, totalPages).map((item, i) =>
          item === "gap" ? (
            <span key={"gap" + i} className="px-1 text-stone-400" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              aria-current={item === page ? "page" : undefined}
              aria-label={(vi ? "Trang " : "Page ") + item}
              onClick={() => onPage(item)}
              className={btn + (item === page ? " bg-green-600 text-white shadow-sm" : " bg-white border border-stone-200 text-stone-700 hover:text-green-700")}
            >
              {item}
            </button>
          ),
        )}
        <button type="button" className={btn + " bg-white border border-stone-200 text-stone-700 hover:text-green-700"} disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          {vi ? "Sau" : "Next"}
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}
