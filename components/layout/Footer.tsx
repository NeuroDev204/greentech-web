"use client";

import Link from "next/link";
import Image from "next/image";
import { Mail, Phone, MapPin } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { usePathname } from "next/navigation";

export default function Footer() {
  const { t } = useI18n();
  const pathname = usePathname();

  if (pathname && pathname.startsWith("/admin")) {
    return null;
  }

  const links = [
    { href: "/",          label: t("navHome") },
    { href: "/products",  label: t("navProducts") },
    { href: "/services",  label: t("navServices") },
    { href: "/solutions", label: t("navSolutions") },
    { href: "/about",     label: t("navAbout") },
    { href: "/contact",   label: t("navContact") },
  ];

  return (
    <footer className="bg-green-950 text-green-200/70">
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-300 via-green-500 to-green-700" />
      <div className="max-w-7xl mx-auto px-6 lg:px-8 pt-16 pb-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 mb-12">

          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="flex items-center gap-2.5 mb-4">
              <Image
                src="/logo-mark.png"
                alt="GreenTech logo"
                width={36}
                height={36}
                className="w-9 h-9 rounded-lg bg-white object-contain"
              />
              <span className="text-[16px] font-bold text-white">
                Green<span className="text-amber-300">Tech</span> Solution
              </span>
            </Link>
            <p className="text-[13px] leading-relaxed max-w-xs text-green-200/60 mb-6">
              {t("abP")}
            </p>
            <div className="space-y-2.5">
              <a href="mailto:info@gtsol.vn" className="flex items-center gap-2.5 text-[13px] hover:text-amber-300 transition-colors">
                <Mail size={14} className="text-green-400 flex-shrink-0" />
                info@gtsol.vn
              </a>
              <a href="tel:+840337542691" className="flex items-center gap-2.5 text-[13px] hover:text-amber-300 transition-colors">
                <Phone size={14} className="text-green-400 flex-shrink-0" />
                033 754 2691
              </a>
              <div className="flex items-center gap-2.5 text-[13px]">
                <MapPin size={14} className="text-green-400 flex-shrink-0" />
                Số 1B, Đường số 30, KP 27, P. An Khánh, TP.HCM
              </div>
            </div>
          </div>

          {/* Navigation */}
          <div>
            <h4 className="text-[11px] font-bold text-green-300/60 tracking-widest uppercase mb-4">Navigation</h4>
            <ul className="space-y-2.5">
              {links.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className="text-[13px] hover:text-amber-300 transition-colors">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

        </div>

        {/* Bottom bar */}
        <div className="border-t border-green-900 pt-6 flex flex-col sm:flex-row justify-between items-center gap-3">
          <span className="text-[12px] text-green-300/50">{t("ftCopy")}</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="text-[12px] hover:text-amber-300 transition-colors">
              {t("ftPriv")}
            </Link>
            <Link href="/terms" className="text-[12px] hover:text-amber-300 transition-colors">
              {t("ftTerms")}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
