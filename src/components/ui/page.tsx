import type { ReactNode } from "react";

/**
 * One content container for every staff screen, so the left and right edges stay put when you move
 * between pages and line up with the top bar (docs/DESIGN.md › Layout). Reading pages (forms, lists)
 * pass `narrow` to keep a comfortable line length; the column sits at the start edge, never floating
 * in the middle of a wide screen.
 */
export const PAGE_CLASS = "mx-auto w-full max-w-7xl px-4 py-6 sm:px-8 sm:py-8";

export function Page({ children, narrow }: { children: ReactNode; narrow?: "md" | "lg" | "xl" }) {
  const width =
    narrow === "md" ? "max-w-3xl" : narrow === "lg" ? "max-w-4xl" : narrow === "xl" ? "max-w-5xl" : "";
  return (
    <main className={PAGE_CLASS}>
      <div className={width}>{children}</div>
    </main>
  );
}

/**
 * The same page header everywhere: title and quiet context on the start side, the page's actions on the
 * end side. 22px title, 24px below it.
 */
export function PageHeader({
  title,
  meta,
  actions,
}: {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-[22px] font-semibold leading-tight">{title}</h1>
        {meta && <p className="num text-[15px] text-muted">{meta}</p>}
      </div>
      {actions && <div className="ms-auto flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}
