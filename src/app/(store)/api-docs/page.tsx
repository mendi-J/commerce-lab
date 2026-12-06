import type { Metadata } from "next";
import { API_GROUPS, accessLabel } from "@/server/openapi";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "API documentation · CommerceLab" };

const METHOD_TONE: Record<string, string> = {
  GET: "bg-sky-50 text-sky-700 ring-sky-200",
  POST: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PUT: "bg-amber-50 text-amber-800 ring-amber-200",
  PATCH: "bg-violet-50 text-violet-700 ring-violet-200",
  DELETE: "bg-rose-50 text-rose-700 ring-rose-200",
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export default function ApiDocsPage() {
  return (
    <div className="container-page py-10">
      <PageHeader
        title="API documentation"
        description="The REST API used by the CommerceLab web app and its upcoming Android and iOS clients."
      />
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="API sections" className="lg:sticky lg:top-6 lg:self-start">
          <ul className="space-y-1 text-sm">
            <li><a href="#conventions" className="block rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900">Conventions</a></li>
            {API_GROUPS.map((g) => (
              <li key={g.tag}>
                <a href={`#${slug(g.tag)}`} className="flex justify-between rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                  {g.tag}
                  <span className="text-slate-400">{g.endpoints.length}</span>
                </a>
              </li>
            ))}
          </ul>
          <a href="/api/openapi.json" className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">Download OpenAPI JSON</a>
        </nav>

        <div className="min-w-0 space-y-12">
          <section id="conventions" className="space-y-3 text-sm leading-6 text-slate-700">
            <h2 className="text-lg font-semibold text-slate-900">Conventions</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Base path <code className="rounded bg-slate-100 px-1">/api/v1</code>. JSON in and out. Amounts are whole Naira (NGN).</li>
              <li>Success: <code className="rounded bg-slate-100 px-1">{"{ data }"}</code>. Errors: <code className="rounded bg-slate-100 px-1">{"{ error: { code, message, details: { fields }, requestId } }"}</code>. Every response carries <code className="rounded bg-slate-100 px-1">x-request-id</code>.</li>
              <li>Browsers authenticate with the httpOnly <code className="rounded bg-slate-100 px-1">cl_session</code> cookie; mutations must come from the app&apos;s origin. Mobile clients send <code className="rounded bg-slate-100 px-1">x-client-type: mobile</code> when signing in to receive a token, then <code className="rounded bg-slate-100 px-1">Authorization: Bearer &lt;token&gt;</code>.</li>
              <li>Status codes: 400 validation, 401 not signed in or session expired, 403 forbidden, 404 not found (also for other users&apos; records), 409 conflict, 422 business rule, 423 locked, 429 rate limited (with <code className="rounded bg-slate-100 px-1">retry-after</code>).</li>
              <li>Checkout and payment creation take an <code className="rounded bg-slate-100 px-1">idempotencyKey</code>; repeating a request with the same key returns the original result.</li>
            </ul>
          </section>

          {API_GROUPS.map((g) => (
            <section key={g.tag} id={slug(g.tag)} className="scroll-mt-6">
              <h2 className="text-lg font-semibold text-slate-900">{g.tag}</h2>
              <p className="mt-1 text-sm text-slate-600">{g.description}</p>
              <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {g.endpoints.map((e) => (
                  <details key={e.method + e.path} className="group">
                    <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50">
                      <span className={`w-16 rounded px-2 py-0.5 text-center text-xs font-semibold ring-1 ring-inset ${METHOD_TONE[e.method]}`}>{e.method}</span>
                      <code className="text-sm font-medium text-slate-900">{e.path}</code>
                      <span className="text-sm text-slate-600">{e.summary}</span>
                      <span className="ml-auto text-xs text-slate-500">{accessLabel(e.access)}</span>
                    </summary>
                    <div className="space-y-3 border-t border-slate-100 bg-slate-50 px-4 py-3 text-sm">
                      {e.notes && <p className="text-slate-700">{e.notes}</p>}
                      {e.query && <FieldTable title="Query parameters" fields={e.query} />}
                      {e.body && <FieldTable title="Request body" fields={e.body} />}
                      {!e.notes && !e.query && !e.body && <p className="text-slate-500">No parameters.</p>}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function FieldTable({ title, fields }: { title: string; fields: Record<string, string> }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <dl className="mt-1 grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-1">
        {Object.entries(fields).map(([k, v]) => (
          <div key={k} className="contents">
            <dt><code className="text-slate-900">{k}</code></dt>
            <dd className="text-slate-600">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
