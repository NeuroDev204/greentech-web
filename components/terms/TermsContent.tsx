"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { CONTACT } from "@/lib/contact";
import { getTermsContent } from "@/lib/terms";
import PageHero from "@/components/ui/PageHero";

/** Bilingual Terms of Use view with quick summary, sticky TOC, and numbered clauses. */
export default function TermsContent() {
  const { lang } = useI18n();
  const content = getTermsContent(lang);
  const [activeId, setActiveId] = useState<string>(content.sections[0]?.id ?? "scope");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const elements = content.sections
      .map((s) => document.getElementById(`sec-${s.id}`))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id.replace(/^sec-/, ""));
        }
      },
      { rootMargin: "-112px 0px -65% 0px", threshold: 0 }
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [content.sections]);

  return (
    <>
      <PageHero
        label={content.heroLabel}
        title={content.heroTitle}
        subtitle={content.heroSubtitle}
      />

      <section className="py-16 lg:py-24 px-6 lg:px-8 bg-white">
        <div className="max-w-7xl mx-auto">
          {/* Quick 5-point summary */}
          <div className="rounded-[2rem] bg-[#f6f3ea] border border-green-200 p-7 lg:p-9 mb-12 clay-sm">
            <div className="text-[11px] font-bold text-green-700 tracking-[0.18em] uppercase mb-2">
              {content.summaryBadge}
            </div>
            <h2 className="text-[24px] sm:text-[28px] font-black text-stone-800 tracking-tight mb-5">
              {content.summaryTitle}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {content.summary.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl p-4 border border-stone-200/70 flex gap-3 items-start"
                >
                  <span className="w-6 h-6 rounded-full bg-green-600 text-white text-[12px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="text-[13.5px] text-stone-700 leading-relaxed">{item}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 2-Column Sticky TOC + Numbered Clauses */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <aside
              aria-label={content.tocTitle}
              className="lg:col-span-4 lg:sticky lg:top-24 rounded-[2rem] bg-[#f6f3ea] p-6 border border-stone-200/70"
            >
              <div className="text-[11px] font-bold text-stone-400 tracking-[0.18em] uppercase mb-4">
                {content.tocTitle}
              </div>
              <nav className="space-y-1.5">
                {content.sections.map((section) => {
                  const isActive = activeId === section.id;
                  return (
                    <a
                      key={section.id}
                      href={`#sec-${section.id}`}
                      onClick={() => setActiveId(section.id)}
                      aria-current={isActive ? "location" : undefined}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] transition-colors ${
                        isActive
                          ? "bg-green-100 text-green-700 font-bold"
                          : "text-stone-600 hover:bg-white"
                      }`}
                    >
                      <span className="text-[11px] font-bold text-green-700 flex-shrink-0">
                        {section.num}
                      </span>
                      <span>{section.title}</span>
                    </a>
                  );
                })}
              </nav>
            </aside>

            <div className="lg:col-span-8 space-y-6">
              {content.sections.map((section) => (
                <article
                  key={section.id}
                  id={`sec-${section.id}`}
                  className="scroll-mt-24 rounded-[2rem] bg-white border border-stone-200/80 p-7 lg:p-8 clay-sm"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-green-100 text-green-800 text-[12px] font-extrabold flex-shrink-0">
                      {section.num}
                    </span>
                    <h2 className="text-[20px] sm:text-[22px] font-black text-stone-800 tracking-tight">
                      {section.title}
                    </h2>
                  </div>
                  <div className="space-y-3 text-[15px] text-stone-600 leading-relaxed">
                    {section.body.map((paragraph, pIdx) => (
                      <p key={pIdx}>{paragraph}</p>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Bottom Legal Contact CTA */}
          <div className="mt-10 rounded-[2rem] bg-green-950 text-white p-8 lg:p-10 clay flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-[22px] font-black tracking-tight mb-2">
                {content.contactTitle}
              </h2>
              <p className="text-[14.5px] text-green-200/80 max-w-xl leading-relaxed">
                {content.contactDescription}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-amber-300 font-semibold">
                <a
                  href={CONTACT.emailHref}
                  className="inline-flex items-center gap-1.5 hover:text-amber-200 transition-colors"
                >
                  <Mail size={14} className="flex-shrink-0" />
                  {CONTACT.email}
                </a>
                <a
                  href={CONTACT.phoneHref}
                  className="inline-flex items-center gap-1.5 hover:text-amber-200 transition-colors"
                >
                  <Phone size={14} className="flex-shrink-0" />
                  {CONTACT.phone}
                </a>
                <span className="inline-flex items-center gap-1.5 text-green-200/80 font-normal">
                  <MapPin size={14} className="text-amber-300 flex-shrink-0" />
                  {content.officeAddress}
                </span>
              </div>
            </div>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center px-6 py-3.5 rounded-full bg-amber-300 text-stone-900 font-bold text-[14px] hover:bg-amber-200 transition-colors whitespace-nowrap"
            >
              {content.contactCta}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
