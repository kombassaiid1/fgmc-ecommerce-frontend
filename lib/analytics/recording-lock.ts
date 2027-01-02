/**
 * rrweb can only record once per page. Remote help has the priority: while it shares the screen,
 * the analytics recording stops.
 */
const EVENT = "fgmc:remote-sharing";
let sharing = false;

export function setRemoteSharing(next: boolean) {
  sharing = next;
  window.dispatchEvent(new Event(EVENT));
}

export function watchRemoteSharing(notify: (sharing: boolean) => void) {
  const listen = () => notify(sharing);
  window.addEventListener(EVENT, listen);
  listen();
  return () => window.removeEventListener(EVENT, listen);
}
