import type { Page } from '@playwright/test';

/**
 * Requests made from a page's workers, carried through the page itself (10 Dec 2026), for a browser engine whose workers'
 * requests the journeys' stand-ins never see: Playwright's Apple engine does not pass a worker's request through
 * page.route (found by the map journeys' probe on the publishing machine: "no answer"). The map engine fetches its
 * tiles in its workers, so there the map could never draw from the stand-in.
 *
 * Installed by a journey, before the app's own code runs, and only where the probe found the need. Nothing in the app
 * changes: each worker the page starts is started with a few lines ahead of its own script, which hand any http(s)
 * request it makes to the page (over a BroadcastChannel, which leaves the workers' own messages alone); the page makes
 * the same request, where page.route answers it (and the stand-ins' ledgers, and their watch for the old map servers,
 * see it), and hands the answer back. Every http(s) request a worker makes goes this way, whatever its address.
 */
export const RELAY_CHANNEL = 'journeys-worker-relay';

/** Runs in the page, before its scripts. */
function pageSide(channel: string): void {
  const w = window as unknown as { __workerRelay?: boolean; __workerRelayed?: number };
  if (w.__workerRelay) return;
  w.__workerRelay = true;
  w.__workerRelayed = 0;
  const ch = new BroadcastChannel(channel);
  ch.onmessage = async (m: MessageEvent) => {
    const d = m.data as { kind: string; id: string; url: string; method: string; headers: Array<[string, string]>; body?: ArrayBuffer };
    if (d?.kind !== 'ask') return;
    w.__workerRelayed = (w.__workerRelayed ?? 0) + 1;
    try {
      const r = await fetch(d.url, { method: d.method, headers: d.headers, body: d.body, cache: 'no-store' });
      const body = await r.arrayBuffer();
      ch.postMessage({ kind: 'answer', id: d.id, status: r.status, statusText: r.statusText, headers: [...r.headers], body });
    } catch (e) { ch.postMessage({ kind: 'answer', id: d.id, error: String(e) }); }
  };
  // Runs in each worker, ahead of its own script.
  const workerSide = (name: string) => {
    const relay = new BroadcastChannel(name);
    const me = Math.random().toString(36).slice(2);
    const waiting = new Map<string, { ok: (r: Response) => void; fail: (e: unknown) => void }>();
    let n = 0;
    relay.onmessage = (m: MessageEvent) => {
      const d = m.data as { kind: string; id: string; error?: string; status: number; statusText: string; headers: Array<[string, string]>; body: ArrayBuffer };
      if (d?.kind !== 'answer') return;
      const w = waiting.get(d.id);
      if (!w) return;
      waiting.delete(d.id);
      if (d.error != null) w.fail(new TypeError(`Failed to fetch (${d.error})`));
      else w.ok(new Response([101, 204, 205, 304].includes(d.status) ? null : d.body, { status: d.status, statusText: d.statusText, headers: d.headers }));
    };
    const plain = self.fetch.bind(self);
    self.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      if (!/^https?:/.test(req.url)) return plain(input, init);
      return new Promise<Response>((ok, fail) => {
        const id = `${me}:${n++}`;
        if (req.signal?.aborted) { fail(new DOMException('Aborted', 'AbortError')); return; }
        req.signal?.addEventListener('abort', () => { if (waiting.delete(id)) fail(new DOMException('Aborted', 'AbortError')); });
        waiting.set(id, { ok, fail });
        const send = (body?: ArrayBuffer) => relay.postMessage({ kind: 'ask', id, url: req.url, method: req.method, headers: [...req.headers], body });
        if (req.method === 'GET' || req.method === 'HEAD') send(); else req.arrayBuffer().then(send, fail);
      });
    };
  };
  const ahead = `(${workerSide.toString()})(${JSON.stringify(channel)});\n`;
  const Plain = window.Worker;
  class RelayedWorker extends Plain {
    constructor(url: string | URL, opts?: WorkerOptions) {
      // A module worker cannot take a script ahead of its own this way; it is started as it is.
      if (opts?.type === 'module') { super(url, opts); return; }
      const src = `${ahead}importScripts(${JSON.stringify(new URL(String(url), location.href).href)});`;
      super(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), opts);
    }
  }
  window.Worker = RelayedWorker;
}

/** Carry this page's workers' requests through the page, from its next load on. */
export async function relayWorkerRequests(page: Page): Promise<void> {
  await page.addInitScript(pageSide, RELAY_CHANNEL);
}

/** How many of the page's workers' requests were carried through it since it opened (0 where none were). */
export const relayedCount = (page: Page) => page.evaluate(() => (window as unknown as { __workerRelayed?: number }).__workerRelayed ?? 0);
