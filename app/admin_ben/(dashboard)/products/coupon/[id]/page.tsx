"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { getCoupon, type Coupon } from "@/lib/api/coupons";
import { CouponEditor } from "../coupon-editor";
import { CouponNotice } from "../coupon-notice";

/** Edits one code. */
export default function EditCouponPage() {
  const id = String(useParams<{ id: string }>().id ?? "");
  const [state, setState] = useState<{ id: string; coupon: Coupon | null; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCoupon(id)
      .then((coupon) => {
        if (!cancelled) setState({ id, coupon, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ id, coupon: null, error: error instanceof Error ? error.message : "Code promo introuvable." });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state?.id !== id) return <CouponNotice>Chargement du code promo…</CouponNotice>;
  if (!state.coupon) return <CouponNotice error>Ce code promo est introuvable : {state.error}</CouponNotice>;
  return <CouponEditor key={state.coupon.id} mode="single" coupon={state.coupon} template={null} />;
}
