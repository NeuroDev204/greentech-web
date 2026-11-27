"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Eye, EyeOff, LogOut, User } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";

/** Admin sign-in / sign-out icon. Only exists on the products page. */
export default function AdminMenu() {
  const pathname = usePathname();
  const { lang } = useI18n();
  const { admin, loading, login, logout } = useAuth();
  const vi = lang === "vi";

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    if (!admin) emailRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, admin]);

  if (!pathname || !pathname.startsWith("/products") || loading) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const err = await login(email.trim(), password);
    busyRef.current = false;
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    setPassword("");
    setShowPw(false);
    setOpen(false);
  };

  const signOut = async () => {
    setOpen(false);
    await logout();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={admin ? (vi ? "Tài khoản quản trị" : "Admin account") : vi ? "Đăng nhập quản trị" : "Admin sign in"}
        className="relative flex items-center justify-center w-9 h-9 text-stone-500 border border-stone-300 rounded-full hover:border-green-500 hover:text-green-700 transition-colors cursor-pointer"
      >
        <User size={16} />
        {admin && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-[#f6f3ea]" />}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-[60] w-72 bg-white border border-stone-200 rounded-2xl shadow-xl p-4">
          {admin ? (
            <div className="space-y-3">
              <div className="text-xs text-stone-500 break-all">
                {vi ? "Đăng nhập với" : "Signed in as"} <span className="font-semibold text-stone-800">{admin.email}</span>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="w-full flex items-center justify-center gap-2 text-xs font-bold text-stone-600 border border-stone-200 hover:bg-stone-50 rounded-xl py-2.5 cursor-pointer"
              >
                <LogOut size={14} />
                {vi ? "Đăng xuất" : "Sign out"}
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3" aria-label={vi ? "Đăng nhập quản trị" : "Admin sign in"}>
              <div className="text-sm font-bold text-stone-800">{vi ? "Đăng nhập quản trị" : "Admin sign in"}</div>
              {error && (
                <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {error}
                </div>
              )}
              <input
                ref={emailRef}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                aria-label="Email"
                autoComplete="username"
                required
                className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-3 text-xs outline-none"
              />
              <div className="relative">
                <input
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={vi ? "Mật khẩu" : "Password"}
                  aria-label={vi ? "Mật khẩu" : "Password"}
                  autoComplete="current-password"
                  required
                  className="w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 pl-3 pr-9 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? (vi ? "Ẩn mật khẩu" : "Hide password") : vi ? "Hiện mật khẩu" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                >
                  {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl py-2.5 cursor-pointer"
              >
                {busy ? (vi ? "Đang đăng nhập..." : "Signing in...") : vi ? "Đăng nhập" : "Sign in"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
