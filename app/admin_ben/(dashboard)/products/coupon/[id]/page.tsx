"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Banner, Button, Card, Text } from "@shopify/polaris";

import { getCoupon, type Coupon } from "@/lib/api/coupons";
import { CouponEditor, COUPONS_URL } from "../coupon-editor";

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

  if (state?.id !== id) {
    return (
      <Card>
        <Text as="p" tone="subdued" alignment="center">
          Chargement du code promo…
        </Text>
      </Card>
    );
  }
  if (!state.coupon) {
    return (
      <Banner tone="critical" title="Ce code promo est introuvable">
        <p>{state.error}</p>
        <Button url={COUPONS_URL}>Retour aux codes promo</Button>
      </Banner>
    );
  }
  return <CouponEditor key={state.coupon.id} mode="single" coupon={state.coupon} template={null} />;
}
