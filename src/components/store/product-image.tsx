"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/cn";

/** Product image with a graceful fallback when the image fails to load. */
export function ProductImage({ src, alt, className, imgClassName, eager }: { src: string | null; alt: string; className?: string; imgClassName?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(!src);
  return (
    <div className={cn("relative overflow-hidden bg-slate-100", className)}>
      {failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400" role="img" aria-label={`${alt} (image unavailable)`}>
          <ImageOff className="h-8 w-8" />
          <span className="text-xs">Image unavailable</span>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src!} alt={alt} loading={eager ? "eager" : "lazy"} onError={() => setFailed(true)} className={cn("h-full w-full object-contain", imgClassName)} />
      )}
    </div>
  );
}
