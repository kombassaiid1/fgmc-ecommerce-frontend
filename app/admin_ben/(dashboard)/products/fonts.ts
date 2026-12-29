import { Bricolage_Grotesque, Figtree } from "next/font/google";

/** Titles, prices and page numbers. */
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--pm-font-display" });
/** Everything that is read or typed. */
const body = Figtree({ subsets: ["latin"], variable: "--pm-font-body" });

/** Put next to the "pm" class, also on what renders outside the page (menus). */
export const pmFonts = `${display.variable} ${body.variable}`;
