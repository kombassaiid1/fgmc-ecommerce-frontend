import Link from "next/link";
import type { ReactNode } from "react";

import { pmFonts } from "../fonts";
import "../products-table.css";

/** What stands in for the form while a code is read, or when it cannot be. */
export function CouponNotice({ error, children }: { error?: boolean; children: ReactNode }) {
  return (
    <div className={`pm ${pmFonts}`}>
      <p className={error ? "pm-alert" : undefined} role={error ? "alert" : "status"}>
        {children}
      </p>
      {error ? <Link href="/admin_ben/products/coupon">Retour aux codes promo</Link> : null}
    </div>
  );
}
