"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

const FRAME_W = 320;
const ASPECTS: { label: string; value: number }[] = [
  { label: "4:3", value: 4 / 3 },
  { label: "1:1", value: 1 },
  { label: "16:9", value: 16 / 9 },
];

interface Props {
  /** Image to crop. */
  file: File;
  onCancel(): void;
  /** Cropped result (or the untouched original when the user keeps it as is). */
  onApply(cropped: File): void;
}

/** Dependency-free crop dialog: drag to move, slider to zoom, pick a frame ratio. */
export default function ImageCropModal({ file, onCancel, onApply }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [aspect, setAspect] = useState(ASPECTS[0].value);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const fw = FRAME_W;
  const fh = Math.round(FRAME_W / aspect);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    setNat(null);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const base = nat ? Math.max(fw / nat.w, fh / nat.h) : 1; // scale that just covers the frame
  const scale = base * zoom;

  const clamp = useCallback(
    (p: { x: number; y: number }, s: number) => {
      if (!nat) return p;
      const mx = Math.max(0, (nat.w * s - fw) / 2);
      const my = Math.max(0, (nat.h * s - fh) / 2);
      return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
    },
    [nat, fw, fh],
  );

  // keep the image covering the frame when ratio or zoom changes
  useEffect(() => {
    setPos((p) => clamp(p, scale));
  }, [scale, clamp]);

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, ox: pos.x, oy: pos.y };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setPos(clamp({ x: d.ox + e.clientX - d.px, y: d.oy + e.clientY - d.py }, scale));
  };
  const onUp = () => {
    drag.current = null;
  };

  const apply = async () => {
    const img = imgRef.current;
    if (!img || !nat || busy) return;
    setBusy(true);
    setErr("");
    try {
      const left = fw / 2 + pos.x - (nat.w * scale) / 2;
      const top = fh / 2 + pos.y - (nat.h * scale) / 2;
      const sx = -left / scale;
      const sy = -top / scale;
      const sw = fw / scale;
      const sh = fh / scale;
      const outW = Math.min(1200, Math.round(sw));
      const outH = Math.round(outW / aspect);
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      const png = file.type === "image/png";
      const blob: Blob | null = await new Promise((res) =>
        canvas.toBlob(res, png ? "image/png" : "image/jpeg", 0.92),
      );
      if (!blob) throw new Error("blob");
      const base = file.name.replace(/\.[^.]+$/, "") || "image";
      onApply(new File([blob], base + (png ? ".png" : ".jpg"), { type: blob.type }));
    } catch {
      setErr("Không cắt được ảnh. Hãy thử ảnh khác.");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] bg-stone-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label="Cắt ảnh" className="bg-white rounded-[2rem] w-full max-w-md shadow-2xl overflow-hidden">
        <div className="bg-stone-50 px-6 py-4 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-800">Cắt ảnh</h3>
          <button type="button" onClick={onCancel} aria-label="Đóng" className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          {err && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{err}</p>}
          <div className="flex justify-center gap-2">
            {ASPECTS.map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={() => setAspect(a.value)}
                className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${aspect === a.value ? "bg-green-600 text-white" : "bg-stone-100 text-stone-600 hover:text-green-700"}`}
              >
                {a.label}
              </button>
            ))}
          </div>
          <div
            className="relative mx-auto overflow-hidden bg-stone-200 rounded-xl touch-none cursor-grab active:cursor-grabbing select-none"
            style={{ width: fw, height: fh }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            {src && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={src}
                alt=""
                draggable={false}
                onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                className="absolute max-w-none pointer-events-none"
                style={
                  nat
                    ? {
                        width: nat.w * scale,
                        height: nat.h * scale,
                        left: fw / 2 + pos.x - (nat.w * scale) / 2,
                        top: fh / 2 + pos.y - (nat.h * scale) / 2,
                      }
                    : { visibility: "hidden" }
                }
              />
            )}
          </div>
          <label className="flex items-center gap-3 text-xs font-bold text-stone-500">
            Thu phóng
            <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-green-600" />
          </label>
          <div className="flex justify-between gap-3 pt-1">
            <button type="button" onClick={() => onApply(file)} className="text-xs font-bold text-stone-500 hover:bg-stone-100 px-4 py-2.5 rounded-xl cursor-pointer">
              Giữ nguyên ảnh
            </button>
            <div className="flex gap-3">
              <button type="button" onClick={onCancel} className="text-xs font-bold text-stone-500 hover:bg-stone-100 px-4 py-2.5 rounded-xl cursor-pointer">
                Hủy
              </button>
              <button type="button" onClick={apply} disabled={!nat || busy} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer">
                {busy ? "Đang cắt..." : "Cắt & dùng"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
