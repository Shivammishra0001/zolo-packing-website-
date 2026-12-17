import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, FileCheck2, Globe, Landmark, Megaphone, Package, type LucideIcon } from "lucide-react";
import { request } from "@/lib/api/client";
import { RESOURCES } from "./content";
import { ICON_DISC, Reveal, SectionHead } from "./shared";

/* Business resources, managed in Admin → CMS without any new admin screen:
     key  marketplace-resource-<topic>   (e.g. marketplace-resource-start)
     title → card title, body → summary; a body line "Link: /path" or
     "Link: https://…" makes the card a link. Inactive blocks are not served.
   A default topic with no CMS block shows "Guide in preparation" — never a
   link to a page that does not exist. */

const PREFIX = "marketplace-resource-";
const ICONS: Record<string, LucideIcon> = { start: BookOpen, "branding-packaging": Package, "digital-marketing": Megaphone, "government-schemes": Landmark, registration: FileCheck2, export: Globe };

type CmsBlock = { key: string; title: string | null; body: string | null; sortOrder: number };
type Resource = { key: string; title: string; body: string; href: string | null };

function fromBlock(b: CmsBlock, fallback?: { title: string; body: string }): Resource {
  const lines = (b.body ?? "").split(/\r?\n/);
  const linkLine = lines.find((l) => /^\s*link:\s*\S+/i.test(l));
  const raw = linkLine?.replace(/^\s*link:\s*/i, "").trim() ?? "";
  // Only site paths or https URLs — never javascript: or other schemes.
  const href = /^\/(?!\/)/.test(raw) || /^https:\/\//i.test(raw) ? raw : null;
  const body = lines.filter((l) => l !== linkLine).join(" ").trim();
  return { key: b.key.slice(PREFIX.length), title: b.title?.trim() || fallback?.title || b.key, body: body || fallback?.body || "", href };
}

export default function Resources() {
  const [blocks, setBlocks] = useState<CmsBlock[] | null>(null);
  useEffect(() => {
    let alive = true;
    request<{ blocks: CmsBlock[] }>("/public/cms", { auth: false })
      .then((r) => alive && setBlocks(r.blocks.filter((b) => b.key.startsWith(PREFIX))))
      .catch(() => alive && setBlocks([])); // the defaults still render, all marked "in preparation"
    return () => { alive = false; };
  }, []);

  const byKey = new Map((blocks ?? []).map((b) => [b.key.slice(PREFIX.length), b]));
  const items: Resource[] = [
    ...RESOURCES.topics.map((t) => (byKey.has(t.key) ? fromBlock(byKey.get(t.key)!, t) : { ...t, href: null })),
    ...(blocks ?? []).filter((b) => !RESOURCES.topics.some((t) => PREFIX + t.key === b.key)).sort((a, b) => a.sortOrder - b.sortOrder).map((b) => fromBlock(b)),
  ];

  return (
    <section id="resources" className="scroll-mt-20 py-9 lg:py-10" aria-labelledby="mp-res-title">
      <div className="shell">
        <SectionHead id="mp-res-title" eyebrow={RESOURCES.eyebrow} title={RESOURCES.title} body={RESOURCES.body} />
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((r, i) => {
            const Icon = ICONS[r.key] ?? BookOpen;
            const external = r.href?.startsWith("https://");
            const inner = (
              <>
                <span className={`${ICON_DISC} h-11 w-11`}><Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-extrabold leading-snug text-dark-900">{r.title}</span>
                  {r.body && <span className="mt-1 block text-[13.5px] leading-[1.5] text-dark-600">{r.body}</span>}
                  {r.href
                    ? <span className="mt-2 inline-flex items-center gap-1 text-[13px] font-bold text-green-600">{RESOURCES.read} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
                    : <span className="mt-2 inline-block rounded-full bg-dark-100 px-2 py-0.5 text-[11.5px] font-semibold text-dark-600">{RESOURCES.pending}</span>}
                </span>
              </>
            );
            const cls = "flex h-full items-start gap-3.5 rounded-[12px] border border-dark-200 bg-white p-4";
            return (
              <Reveal as="li" key={r.key} delay={i * 0.03}>
                {!r.href ? <div className={cls}>{inner}</div>
                  : external ? <a href={r.href} target="_blank" rel="noopener noreferrer" className={`${cls} transition-colors hover:border-green-300`}>{inner}</a>
                  : <Link to={r.href} className={`${cls} transition-colors hover:border-green-300`}>{inner}</Link>}
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
