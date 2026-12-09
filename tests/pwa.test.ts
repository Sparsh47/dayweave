import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

test("every manifest icon declares an existing PNG with the advertised dimensions", () => {
  const manifest = JSON.parse(
    readFileSync("src/app/manifest.webmanifest", "utf8"),
  );
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok(
    manifest.icons.some(
      (icon: { purpose: string }) => icon.purpose === "maskable",
    ),
  );
  for (const icon of manifest.icons) {
    const data = readFileSync("public" + icon.src);
    assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(
      `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`,
      icon.sizes,
    );
  }
});

test("notification clicks preserve app deep links and keep unrelated origins outside the worker", async () => {
  const handlers = new Map<string, (event: unknown) => void>();
  const opened: string[] = [];
  const focused: string[] = [];
  const origin = "https://journal.example";
  const existingUrl = origin + "/?view=timetable";
  const worker = {
    location: { origin },
    addEventListener(name: string, handler: (event: unknown) => void) {
      handlers.set(name, handler);
    },
    clients: {
      matchAll: async () => [
        {
          url: existingUrl,
          focus: async () => {
            focused.push(existingUrl);
          },
        },
      ],
      openWindow: async (url: string) => {
        opened.push(url);
      },
    },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self: worker, URL });
  for (const url of [
    "/?view=timetable",
    "/?view=habits&date=2028-02-29",
    "https://unrelated.example/",
  ]) {
    let completion: Promise<void> | undefined;
    handlers.get("notificationclick")!({
      notification: { data: { url }, close() {} },
      waitUntil(work: Promise<void>) {
        completion = work;
      },
    });
    await completion;
  }
  assert.deepEqual(focused, [existingUrl]);
  assert.deepEqual(opened, [
    origin + "/?view=habits&date=2028-02-29",
    origin + "/",
  ]);
});
