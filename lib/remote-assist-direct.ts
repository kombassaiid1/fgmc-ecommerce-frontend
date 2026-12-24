/**
 * The direct line between the admin's browser and the customer's tab (WebRTC), which spares the trip through the
 * server, as remote desktop tools do. The server only introduces the two sides, and carries everything when the
 * networks do not allow a direct line.
 */

/** Tells each side the public address under which the other can reach it. */
const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
/** An introduction is sent once, with the addresses found by then. */
const GATHER_MS = 1500;
/** A message travels in pieces no browser refuses. */
const PIECE = 16_000;
const LAST = 1;
const GZIP = 2;

export type DirectLink = { send: (message: unknown) => void; close: () => void; isOpen: () => boolean };
type Handlers<T> = { onOpen: () => void; onMessage: (message: T) => void; onClose: () => void };

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer());
}

/** Sends and receives whole messages, in order, on a data channel. */
function wire<T>(peer: RTCPeerConnection, channel: RTCDataChannel, handlers: Handlers<T>) {
  channel.binaryType = "arraybuffer";
  let outgoing = Promise.resolve();
  let incoming = Promise.resolve();
  let pieces: Uint8Array<ArrayBuffer>[] = [];
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    channel.close();
    peer.close();
    handlers.onClose();
  };

  channel.onopen = () => handlers.onOpen();
  channel.onclose = close;
  peer.onconnectionstatechange = () => {
    if (peer.connectionState === "failed" || peer.connectionState === "disconnected") close();
  };

  channel.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
    const piece = new Uint8Array(data);
    pieces.push(piece.slice(1));
    if (!(piece[0] & LAST)) return;
    const parts = pieces;
    pieces = [];
    incoming = incoming
      .then(async () => {
        let bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
        if (piece[0] & GZIP) bytes = await pipe(bytes, new DecompressionStream("gzip"));
        if (!closed) handlers.onMessage(JSON.parse(new TextDecoder().decode(bytes)) as T);
      })
      .catch(close);
  };

  const send = (message: unknown) => {
    outgoing = outgoing
      .then(async () => {
        let bytes = new Uint8Array(new TextEncoder().encode(JSON.stringify(message)));
        const zipped = bytes.length > PIECE && typeof CompressionStream !== "undefined";
        if (zipped) bytes = await pipe(bytes, new CompressionStream("gzip"));
        for (let start = 0; start < bytes.length && !closed; start += PIECE) {
          const part = bytes.subarray(start, start + PIECE);
          const piece = new Uint8Array(part.length + 1);
          piece[0] = (start + PIECE >= bytes.length ? LAST : 0) | (zipped ? GZIP : 0);
          piece.set(part, 1);
          channel.send(piece);
        }
      })
      .catch(close);
  };

  return { send, close, isOpen: () => !closed && channel.readyState === "open" };
}

/** The local description, once it lists the addresses it can be reached at. */
async function described(peer: RTCPeerConnection) {
  if (peer.iceGatheringState !== "complete") {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, GATHER_MS);
      peer.addEventListener("icegatheringstatechange", () => {
        if (peer.iceGatheringState !== "complete") return;
        clearTimeout(timer);
        resolve();
      });
    });
  }
  return peer.localDescription!.sdp;
}

/** The admin's side: proposes the line. Give the returned `accept` the customer's reply. */
export async function offerDirect<T>(handlers: Handlers<T>) {
  const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const link: DirectLink = wire(peer, peer.createDataChannel("assist"), handlers);
  await peer.setLocalDescription(await peer.createOffer());
  return {
    link,
    sdp: await described(peer),
    accept: (sdp: string) => void peer.setRemoteDescription({ type: "answer", sdp }).catch(link.close),
  };
}

/** The customer's side: answers the proposal. */
export async function answerDirect<T>(offer: string, handlers: Handlers<T>) {
  const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  let link: ReturnType<typeof wire> | undefined;
  let closed = false;
  peer.ondatachannel = ({ channel }) => {
    link = wire(peer, channel, handlers);
    if (channel.readyState === "open") handlers.onOpen();
  };
  await peer.setRemoteDescription({ type: "offer", sdp: offer });
  await peer.setLocalDescription(await peer.createAnswer());
  return {
    sdp: await described(peer),
    link: {
      send: (message: unknown) => link?.send(message),
      isOpen: () => !closed && (link?.isOpen() ?? false),
      close: () => {
        closed = true;
        if (link) link.close();
        else peer.close();
      },
    } satisfies DirectLink,
  };
}
