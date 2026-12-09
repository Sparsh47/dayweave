// The offline document contains no workspace information. All other content comes
// from the network, so signing out cannot leave private pages in a worker cache.
const offlineDocument = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8f8f3"><title>Offline · Dayweave</title>
<style>
  :root { color-scheme: light dark; --paper:#f8f8f3; --ink:#212e28; --muted:#58665e; --accent:#285e49; --on-accent:#fff; }
  @media(prefers-color-scheme:dark){ :root { --paper:#202722; --ink:#edf1e9; --muted:#b5c2b6; --accent:#a3c5ac; --on-accent:#182d20; } }
  * { box-sizing:border-box } body { margin:0; min-height:100vh; min-height:100dvh; display:grid; place-items:center; padding:2rem; background:var(--paper); color:var(--ink); font:1rem/1.55 system-ui,sans-serif; }
  main { max-width:28rem } .brand { display:flex; align-items:center; gap:.65rem; font:1.6rem Georgia,serif; } h1 { margin:1.9rem 0 .7rem; font:normal clamp(2.55rem,8vw,3.8rem)/1.05 Georgia,serif; letter-spacing:-.05em; }
  p { color:var(--muted); margin:0 0 1.5rem } a { display:inline-block; color:var(--on-accent); background:var(--accent); padding:.65rem 1.1rem; border-radius:.5rem; text-decoration:none; font-weight:600; } a:focus-visible { outline:3px solid var(--accent); outline-offset:3px; }
</style></head><body><main><div class="brand"><svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 64 64" aria-hidden="true">
  
  <rect width="64" height="64" rx="16" fill="#e4eee1"/>
  <g transform="rotate(-45 32 32)" fill="none" stroke="#244f41" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="8" y="24.5" width="48" height="15" rx="7.5"/>
    <path d="M39.5 16a7.5 7.5 0 0 0-15 0v32a7.5 7.5 0 0 0 15 0z"/>
    <path d="M18.7 24.5h11.6M33.7 39.5h11.6M39.5 18.7v11.6M24.5 33.7v11.6" stroke="#e4eee1" stroke-width="8.8" stroke-linecap="butt"/>
    <path d="M17.5 24.5h14M32.5 39.5h14M39.5 17.5v14M24.5 32.5v14" stroke-linecap="butt"/>
  </g>
</svg><span>Dayweave</span></div>
<h1>You’re offline</h1><p>Reconnect to your Dayweave server to open your workspace.</p><a href="">Try again</a></main></body></html>`;

self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/")
  )
    return;
  event.respondWith(
    fetch(request, { cache: "no-store" }).catch(
      () =>
        new Response(offlineDocument, {
          status: 503,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
          },
        }),
    ),
  );
});

function notificationPath(value) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  )
    return "/";
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin || url.pathname.startsWith("//"))
      return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    /* Show a generic reminder for an unreadable payload. */
  }
  const title =
    typeof payload?.title === "string" && payload.title.trim()
      ? payload.title
      : "Dayweave";
  const options = {
    body:
      typeof payload?.body === "string"
        ? payload.body
        : "Open your workspace to review your schedule.",
    icon: "/brand/icon-192.png",
    data: { url: notificationPath(payload?.url) },
  };
  if (typeof payload?.tag === "string" && payload.tag)
    options.tag = payload.tag;
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const stored = event.notification.data?.url;
      // A click can arrive after the service worker has been updated.
      const destination = self.location.origin + notificationPath(stored);
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const opened = windows.find((client) => client.url === destination);
      if (opened) await opened.focus();
      else await self.clients.openWindow(destination);
    })(),
  );
});
