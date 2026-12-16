import { Megaphone } from "lucide-react";
import { connection } from "next/server";

import { VacationProvider } from "@/components/vacation-reminder";
import { getBackendBaseUrl } from "@/lib/backend-url";

/**
 * The holiday ("congé") message set in the site settings, shown while that mode is on. Read on every request, so
 * switching it on or off shows at once. When the backend does not answer, nothing is shown.
 */
export async function VacationNotice({ children }: { children: React.ReactNode }) {
  // Outside the try: this is how Next learns the page cannot be prerendered.
  await connection();
  let message = "";
  try {
    const response = await fetch(`${getBackendBaseUrl()}/settings`, { cache: "no-store" });
    const data = response.ok ? ((await response.json()) as { vacationEnabled?: boolean; vacationMessage?: string } | null) : null;
    if (data?.vacationEnabled) message = data.vacationMessage?.trim() ?? "";
  } catch {
    // no notice
  }
  if (!message) return children;

  return (
    <VacationProvider message={message}>
      {/* When snow is on, the string lights hang 34px under the header: the band starts below them. */}
      <aside aria-label="Information importante" className="bg-[#f2f5fa] [html[data-snow]_&]:pt-9">
        <div className="bg-[#c4121f] text-white shadow-[0_4px_14px_rgba(15,31,69,0.22)]">
          <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3 px-4 py-6 text-center sm:flex-row sm:gap-5 sm:px-6 sm:text-left">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-[#c4121f]">
              <Megaphone className="size-7" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold uppercase tracking-widest">Information importante</p>
              <p className="mt-1 whitespace-pre-line break-words text-xl font-semibold leading-snug sm:text-2xl">{message}</p>
            </div>
          </div>
        </div>
      </aside>
      {children}
    </VacationProvider>
  );
}
