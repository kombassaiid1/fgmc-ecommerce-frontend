/* Back office service worker: receives push notifications (orders, messages, e-mails), even with the tab closed.
 * It has no fetch handler, so it never touches the pages themselves. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Notification", body: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // The page tells the person itself (toast and chime) when they are looking at it; it only needs a nudge to refresh.
      windows.forEach((client) => client.postMessage({ type: "push" }));
      if (windows.some((client) => client.visibilityState === "visible" && client.focused)) return;

      await self.registration.showNotification(data.title || "Notification", {
        body: data.body || "",
        icon: "/logo.png",
        badge: "/logo.png",
        tag: data.tag,
        renotify: Boolean(data.tag),
        data: { url: data.url || "/admin_ben" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/admin_ben", self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => client.url.startsWith(self.location.origin + "/admin_ben"));
      if (open) {
        await open.focus();
        if ("navigate" in open) await open.navigate(target).catch(() => {});
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
