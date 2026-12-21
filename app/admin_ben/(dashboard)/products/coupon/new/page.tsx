"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banner, Card, Text } from "@shopify/polaris";

import { getCoupon } from "@/lib/api/coupons";
import { couponToForm, type CouponForm } from "@/lib/coupon-utils";
import { CouponEditor } from "../coupon-editor";

/** A new code. `?from=<id>` starts from the rules of an existing one (duplicate). */
function NewCoupon() {
  const from = useSearchParams().get("from");
  const [state, setState] = useState<{ from: string | null; template: CouponForm | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!from) return;
    let cancelled = false;
    getCoupon(from)
      .then((source) => {
        if (cancelled) return;
        setState({
          from,
          error: null,
          template: { ...couponToForm(source), code: "", name: source.name ? `${source.name} (copie)` : "" },
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ from, template: null, error: error instanceof Error ? error.message : "Code promo introuvable." });
      });
    return () => {
      cancelled = true;
    };
  }, [from]);

  if (!from) return <CouponEditor key="new" mode="single" coupon={null} template={null} />;
  if (state?.from !== from) {
    return (
      <Card>
        <Text as="p" tone="subdued" alignment="center">
          Chargement du code à dupliquer…
        </Text>
      </Card>
    );
  }
  if (state.error) {
    return (
      <Banner tone="critical" title="Impossible de dupliquer ce code">
        <p>{state.error}</p>
      </Banner>
    );
  }
  return <CouponEditor key={from} mode="single" coupon={null} template={state.template} />;
}

export default function NewCouponPage() {
  return (
    <Suspense fallback={null}>
      <NewCoupon />
    </Suspense>
  );
}
