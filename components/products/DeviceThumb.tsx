"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";

interface DeviceThumbProps {
  src?: string;
  alt: string;
  className?: string;
  sizes?: string;
  iconSize?: number;
}

export default function DeviceThumb({
  src,
  alt,
  className = "",
  sizes = "64px",
  iconSize = 20,
}: DeviceThumbProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showFallback = !src || failedSrc === src;

  return (
    <div className={`relative bg-stone-100 flex items-center justify-center overflow-hidden ${className}`}>
      {showFallback ? (
        <ImageOff size={iconSize} className="text-stone-400" aria-hidden="true" />
      ) : (
        <Image
          src={src}
          alt={alt}
          fill
          className="object-contain p-1.5"
          sizes={sizes}
          onError={() => setFailedSrc(src)}
        />
      )}
    </div>
  );
}
