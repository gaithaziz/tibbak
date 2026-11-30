import { LanguageSwitch } from "@/components/language-switch";

/** The public booking pages (new booking and manage a booking) share one language switch in the corner. */
export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      <LanguageSwitch className="absolute end-4 top-4 z-10 inline-flex h-10 items-center px-2 text-[14px] text-ink-2 hover:text-ink" />
      {children}
    </div>
  );
}
