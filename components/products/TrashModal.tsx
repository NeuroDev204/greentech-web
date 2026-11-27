"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Search, Trash2, X } from "lucide-react";
import { TrashCategory, TrashDevice, TrashPage } from "@/lib/devices";
import { apiRequest } from "@/lib/api";
import { lastPageIfPast } from "@/lib/pagination";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { useNotify } from "@/components/ui/NotifyProvider";
import Pagination from "@/components/products/Pagination";
import DeviceThumb from "@/components/products/DeviceThumb";
import { inputCls } from "@/components/products/adminUi";

interface Props {
  open: boolean;
  onClose(): void;
  /** Something was restored or permanently deleted: the page should reload its list and categories. */
  onChanged(): void;
}

type Tab = "devices" | "categories";
const PAGE_SIZE = 20;
const pad = (n: number) => String(n).padStart(2, "0");

function formatDeleted(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

export default function TrashModal({ open, onClose, onChanged }: Props) {
  const notify = useNotify();
  const [tab, setTab] = useState<Tab>("devices");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [devices, setDevices] = useState<TrashPage | null>(null);
  const [categories, setCategories] = useState<TrashCategory[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const busyRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    setTab("devices");
    setText("");
    setQuery("");
    setPage(1);
    setDevices(null);
    setCategories(null);
  }, [open]);

  // debounce the search box into the query
  useEffect(() => {
    if (text.trim() === query) return;
    const timer = setTimeout(() => {
      setQuery(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [text, query]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    const done = () => {
      if (!controller.signal.aborted) setLoading(false);
    };
    if (tab === "devices") {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      apiRequest<TrashPage>("/devices/trash?" + params, { signal: controller.signal })
        .then((res) => setDevices(res.data))
        .catch((err) => {
          if (!controller.signal.aborted) notify.error(err, { onRetry: () => setTick((n) => n + 1) });
        })
        .finally(done);
    } else {
      apiRequest<TrashCategory[]>("/device-categories/trash", { signal: controller.signal })
        .then((res) => setCategories(res.data))
        .catch((err) => {
          if (!controller.signal.aborted) notify.error(err, { onRetry: () => setTick((n) => n + 1) });
        })
        .finally(done);
    }
    return () => controller.abort();
  }, [open, tab, page, query, tick, notify]);

  // restoring/purging the last item of the final page leaves that page empty: step back instead of showing "empty"
  useEffect(() => {
    const last = devices ? lastPageIfPast(devices.page, devices.totalPages) : null;
    if (last !== null) setPage(last);
  }, [devices]);

  const close = useCallback(() => {
    if (busyRef.current) return;
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close]);

  const act = async (request: () => Promise<unknown>, doneText: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await request();
      notify.success(doneText);
      setTick((n) => n + 1);
      onChanged();
    } catch (err) {
      notify.error(err);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const restoreDevice = (d: TrashDevice) => act(() => apiRequest("/devices/" + d._id + "/restore", { method: "POST" }), "Đã khôi phục thiết bị.");
  const purgeDevice = (d: TrashDevice) => {
    if (!confirm("Xoá vĩnh viễn \"" + d.nameVi + "\"? Không thể hoàn tác, ảnh của thiết bị cũng sẽ bị xoá.")) return;
    act(() => apiRequest("/devices/" + d._id + "/purge", { method: "DELETE" }), "Đã xoá vĩnh viễn thiết bị.");
  };
  const restoreCategory = (c: TrashCategory) => act(() => apiRequest("/device-categories/" + c._id + "/restore", { method: "POST" }), "Đã khôi phục danh mục.");
  const purgeCategory = (c: TrashCategory) => {
    if (!confirm("Xoá vĩnh viễn danh mục \"" + c.nameVi + "\"? Không thể hoàn tác.")) return;
    act(() => apiRequest("/device-categories/" + c._id + "/purge", { method: "DELETE" }), "Đã xoá vĩnh viễn danh mục.");
  };

  if (!open) return null;

  const tabCls = (active: boolean) =>
    "px-4 py-1.5 rounded-full text-[13px] font-bold cursor-pointer transition-colors " +
    (active ? "bg-green-600 text-white shadow-sm" : "bg-stone-100 text-stone-600 hover:text-green-700");
  const actionBtn = "inline-flex items-center gap-1.5 text-[12px] font-bold px-3 py-1.5 rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ";

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Thùng rác" className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-3xl overflow-hidden shadow-2xl">
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">Thùng rác</h3>
          <button type="button" onClick={close} disabled={busy} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2" role="tablist">
              <button type="button" role="tab" aria-selected={tab === "devices"} className={tabCls(tab === "devices")} onClick={() => setTab("devices")}>
                Thiết bị{devices ? " (" + devices.total + ")" : ""}
              </button>
              <button type="button" role="tab" aria-selected={tab === "categories"} className={tabCls(tab === "categories")} onClick={() => setTab("categories")}>
                Danh mục{categories ? " (" + categories.length + ")" : ""}
              </button>
            </div>
            {tab === "devices" && (
              <div className="relative w-full sm:w-64">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" aria-hidden="true" />
                <input className={inputCls + " pl-9"} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tìm trong thùng rác..." aria-label="Tìm trong thùng rác" />
              </div>
            )}
          </div>

          <div className={"min-h-[8rem] " + (loading ? "opacity-60 transition-opacity" : "")} aria-busy={loading}>
            {tab === "devices" ? (
              devices && devices.items.length > 0 ? (
                <>
                  <ul className="divide-y divide-stone-100">
                    {devices.items.map((d) => (
                      <li key={d._id} className="py-3 flex flex-wrap items-center gap-3">
                        <DeviceThumb src={d.imgSrc} alt={d.nameVi} className="w-12 h-12 rounded-xl border border-stone-200" sizes="48px" iconSize={18} />
                        <div className="flex-1 min-w-[180px]">
                          <div className="font-semibold text-stone-800 text-sm">{d.nameVi}</div>
                          <div className="text-xs text-stone-400">
                            {d.category?.nameVi ?? "—"} · Xoá lúc {formatDeleted(d.deletedAt)}
                          </div>
                          {d.categoryDeleted && (
                            <div className="text-xs text-amber-700 mt-0.5">Khôi phục danh mục &quot;{d.category?.nameVi}&quot; trước (tab Danh mục).</div>
                          )}
                        </div>
                        <button type="button" disabled={busy || d.categoryDeleted} onClick={() => restoreDevice(d)} className={actionBtn + "border-green-200 text-green-700 hover:bg-green-50"}>
                          <RotateCcw className="w-3.5 h-3.5" /> Khôi phục
                        </button>
                        <button type="button" disabled={busy} onClick={() => purgeDevice(d)} className={actionBtn + "border-red-200 text-red-600 hover:bg-red-50"}>
                          <Trash2 className="w-3.5 h-3.5" /> Xoá vĩnh viễn
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Pagination page={devices.page} totalPages={devices.totalPages} total={devices.total} pageSize={devices.pageSize} onPage={setPage} />
                </>
              ) : (
                <p className="text-sm text-stone-500 py-8 text-center">{loading ? "Đang tải..." : query ? "Không có thiết bị nào khớp." : "Thùng rác thiết bị đang trống."}</p>
              )
            ) : categories && categories.length > 0 ? (
              <ul className="divide-y divide-stone-100">
                {categories.map((c) => (
                  <li key={c._id} className="py-3 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[180px]">
                      <div className="font-semibold text-stone-800 text-sm">{c.nameVi}</div>
                      <div className="text-xs text-stone-400">Xoá lúc {formatDeleted(c.deletedAt)}</div>
                      {c.trashedDeviceCount > 0 && (
                        <div className="text-xs text-amber-700 mt-0.5">Còn {c.trashedDeviceCount} thiết bị trong thùng rác — xoá vĩnh viễn chúng trước khi xoá danh mục.</div>
                      )}
                    </div>
                    <button type="button" disabled={busy} onClick={() => restoreCategory(c)} className={actionBtn + "border-green-200 text-green-700 hover:bg-green-50"}>
                      <RotateCcw className="w-3.5 h-3.5" /> Khôi phục
                    </button>
                    <button type="button" disabled={busy || c.trashedDeviceCount > 0} onClick={() => purgeCategory(c)} className={actionBtn + "border-red-200 text-red-600 hover:bg-red-50"}>
                      <Trash2 className="w-3.5 h-3.5" /> Xoá vĩnh viễn
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone-500 py-8 text-center">{loading ? "Đang tải..." : "Thùng rác danh mục đang trống."}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
