/** Shown above an offline product, which only signed-in admins can open. */
export function OfflinePreviewNotice() {
  return (
    <p role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-sm font-medium text-amber-900">
      Produit hors ligne : cet aperçu n’est visible que par les administrateurs connectés.
    </p>
  );
}
