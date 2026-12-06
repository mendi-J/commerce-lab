"use client";

import { useRef } from "react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS, formatBytes } from "@/components/account/constants";

/** Validates files client-side (type, size, count) before they're sent with the form. */
export function checkAttachments(files: File[]): string | null {
  if (files.length > MAX_ATTACHMENTS) return `Attach up to ${MAX_ATTACHMENTS} files`;
  for (const f of files) {
    if (!ATTACHMENT_TYPES.includes(f.type)) return `${f.name}: use an image, PDF or text file`;
    if (f.size > MAX_ATTACHMENT_BYTES) return `${f.name} is larger than 2 MB`;
  }
  return null;
}

export function AttachmentPicker({ files, onChange, error, onError, testId = "attachments" }: { files: File[]; onChange: (f: File[]) => void; error?: string; onError: (msg: string | null) => void; testId?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    const problem = checkAttachments(next);
    onError(problem);
    if (!problem) onChange(next);
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={files.length >= MAX_ATTACHMENTS}
          className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          data-testid={`${testId}-add`}
        >
          <Paperclip className="h-4 w-4" /> Attach files
        </button>
        <span className="text-xs text-slate-500">
          Up to {MAX_ATTACHMENTS} files, 2 MB each · images, PDF or text
        </span>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        accept={ATTACHMENT_TYPES.join(",")}
        className="sr-only"
        aria-label="Attach files"
        data-testid={`${testId}-input`}
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 py-1 pl-2 pr-1 text-xs text-slate-700">
              {f.type.startsWith("image/") ? <ImageIcon className="h-3.5 w-3.5 text-slate-400" /> : <FileText className="h-3.5 w-3.5 text-slate-400" />}
              <span className="max-w-40 truncate">{f.name}</span>
              <span className="text-slate-400">{formatBytes(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => { onChange(files.filter((_, j) => j !== i)); onError(null); }} className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
