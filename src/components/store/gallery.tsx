"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { ProductImage } from "./product-image";

export function Gallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [active, setActive] = useState(0);
  const current = images[active] ?? null;
  return (
    <div className="space-y-3">
      <ProductImage src={current?.url ?? null} alt={current?.alt ?? name} className="aspect-square rounded-2xl border border-slate-200 bg-white" imgClassName="p-8" eager />
      {images.length > 1 && (
        <div className="grid grid-cols-5 gap-2">
          {images.map((img, i) => (
            <button key={img.url} type="button" onClick={() => setActive(i)} aria-label={`Show image ${i + 1}`} aria-current={i === active} className={cn("overflow-hidden rounded-lg border-2 bg-white", i === active ? "border-brand-500" : "border-transparent hover:border-slate-300")}>
              <ProductImage src={img.url} alt={img.alt} className="aspect-square" imgClassName="p-1.5" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
