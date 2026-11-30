"use client";

import { use } from "react";

import CategoriesManager from "../categories-manager";

export default function AdminSubcategoriesPage({
  params,
}: {
  params: Promise<{ categoryId: string }>;
}) {
  const { categoryId } = use(params);
  return <CategoriesManager parentId={categoryId} />;
}
