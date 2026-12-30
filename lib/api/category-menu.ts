import { getCategories, type Category } from "./categories";

/** What the Hero's category panels show of a category: the whole list is several times bigger. */
export type MenuCategory = Pick<Category, "id" | "title" | "slug" | "parentCategoryId">;

export const CATEGORY_MENU_QUERY_KEY = ["category-menu"];

export function toCategoryMenu(categories: Category[]): MenuCategory[] {
  return categories.map(({ id, title, slug, parentCategoryId }) => ({ id, title, slug, parentCategoryId }));
}

/** The browser's fetch, when the server did not send the list with the page. */
export const categoryMenuQuery = {
  queryKey: CATEGORY_MENU_QUERY_KEY,
  queryFn: async () => toCategoryMenu(await getCategories()),
  staleTime: 60_000,
};
