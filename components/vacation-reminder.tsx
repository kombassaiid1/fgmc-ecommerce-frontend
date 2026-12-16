"use client";

import { createContext, useContext } from "react";
import { Megaphone } from "lucide-react";

import { cn } from "@/lib/utils";

/** The congé message while that mode is on, else an empty string. Filled by VacationNotice. */
const VacationContext = createContext("");

export function VacationProvider({ message, children }: { message: string; children: React.ReactNode }) {
  return <VacationContext.Provider value={message}>{children}</VacationContext.Provider>;
}

export function useVacationMessage() {
  return useContext(VacationContext);
}

/** A compact copy of the message, to sit right above an order button. A long message scrolls inside it. */
export function VacationReminder({ className }: { className?: string }) {
  const message = useVacationMessage();
  if (!message) return null;
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[4px] border-2 border-[#c4121f] bg-[#fdecee] px-3 py-2.5 text-left text-[#8a0c16]", className)}>
      <Megaphone className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <p className="max-h-24 min-w-0 overflow-y-auto whitespace-pre-line break-words text-base font-semibold leading-snug">{message}</p>
    </div>
  );
}
