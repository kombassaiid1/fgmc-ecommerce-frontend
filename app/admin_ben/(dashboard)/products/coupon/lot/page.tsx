"use client";

import { CouponEditor } from "../coupon-editor";

/** Many codes with the same rules, each one random and unique. */
export default function BulkCouponPage() {
  return <CouponEditor key="bulk" mode="bulk" coupon={null} template={null} />;
}
