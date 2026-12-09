import assert from "node:assert/strict";
import test from "node:test";
import {
  disableDevice,
  enableDevice,
  forgetSignedOutDevice,
  logoutEndpoint,
  reconcileDevice,
} from "../src/features/settings/device-reminders";

test("device reminder opt-in, resync, key rotation, opt-out retries and logout", async () => {
  const allocated = new Map<string, PropertyDescriptor | undefined>();
  function global(name: string, value: unknown) {
    allocated.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  const values = new Map<string, string>();
  const remote = new Map<string, string>();
  let permission: NotificationPermission = "default",
    prompts = 0,
    sequence = 0;
  let key = "AQ",
    failDelete = false;
  type Mock = {
    endpoint: string;
    options: { applicationServerKey: ArrayBuffer | null };
    unsubscribe: () => Promise<boolean>;
    toJSON: () => { endpoint: string };
  };
  let subscription: Mock | null = null;
  const worker = {
    pushManager: {
      getSubscription: async () => subscription,
      async subscribe({
        applicationServerKey,
      }: {
        applicationServerKey: Uint8Array;
      }) {
        const endpoint = "https://example.test/device/" + ++sequence;
        subscription = {
          endpoint,
          options: {
            applicationServerKey: Uint8Array.from(applicationServerKey).buffer,
          },
          unsubscribe: async () => {
            subscription = null;
            return true;
          },
          toJSON: () => ({ endpoint }),
        };
        return subscription;
      },
    },
  };
  const notification = {
    get permission() {
      return permission;
    },
    requestPermission: async () => {
      prompts++;
      return (permission = "granted");
    },
  };
  global("Notification", notification);
  global("window", {
    isSecureContext: true,
    PushManager: class {},
    Notification: notification,
    matchMedia: () => ({ matches: false }),
  });
  global("navigator", {
    userAgent: "Test browser",
    serviceWorker: {
      register: async () => worker,
      getRegistration: async () => worker,
      ready: Promise.resolve(worker),
    },
  });
  global("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  global("fetch", async (_: string, opts: RequestInit) => {
    const body = opts.body ? JSON.parse(String(opts.body)) : {};
    if (opts.method === "GET") return Response.json({ publicKey: key });
    if (opts.method === "DELETE" && failDelete)
      return Response.json({ error: "Temporary failure" }, { status: 503 });
    if (opts.method === "DELETE") remote.delete(body.endpoint);
    if (opts.method === "POST")
      remote.set(body.subscription.endpoint, body.timezone);
    return Response.json({ ok: true });
  });
  try {
    assert.equal(await reconcileDevice("owner"), "off");
    assert.equal(prompts, 0);
    await enableDevice("owner");
    assert.equal(prompts, 1);
    assert.equal(remote.size, 1);
    remote.clear(); // Simulate a restored database losing a device row.
    assert.equal(await reconcileDevice("owner"), "on");
    assert.equal(prompts, 1);
    assert.equal(sequence, 1);
    assert.equal(
      [...remote.values()][0],
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    key = "Ag";
    await reconcileDevice("owner");
    assert.equal(sequence, 2);
    assert.equal(remote.size, 1);
    failDelete = true;
    await assert.rejects(disableDevice("owner"), /Temporary failure/);
    failDelete = false;
    assert.equal(await reconcileDevice("owner"), "off");
    assert.equal(remote.size, 0);
    await enableDevice("owner");
    const endpoint = await logoutEndpoint("owner");
    assert.equal(remote.has(endpoint!), true);
    remote.delete(endpoint!); // The authenticated logout handler removes this endpoint.
    await forgetSignedOutDevice("owner");
    assert.equal(await reconcileDevice("owner"), "off");
    assert.equal(subscription, null);
    await enableDevice("owner");
    permission = "denied";
    assert.equal(await reconcileDevice("owner"), "off");
    assert.equal(remote.size, 0);
    assert.equal(prompts, 1);
  } finally {
    for (const [name, before] of allocated) {
      if (before) Object.defineProperty(globalThis, name, before);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
