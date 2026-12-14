/** Back to the top of the page, so that what just changed (a filtered list) is seen from its start. */
export function scrollToTop() {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
}
