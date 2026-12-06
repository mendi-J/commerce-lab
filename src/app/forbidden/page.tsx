import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function Forbidden() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
      <ShieldAlert className="h-12 w-12 text-red-500" />
      <h1 className="mt-4 text-2xl font-semibold">Access denied</h1>
      <p className="mt-2 max-w-md text-slate-600">This area is for CommerceLab staff only.</p>
      <Link href="/" className="mt-6 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Back to the store</Link>
    </div>
  );
}
