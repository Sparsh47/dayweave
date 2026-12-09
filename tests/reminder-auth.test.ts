import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { reminderSignature, validSignature } from "../src/features/reminders/authorize";

test("scheduler signatures bind the minute and expire", () => {
  const minute = 23000000;
  const key = "test-only-key";
  const mac = createHmac("sha256", key).update("dayweave:reminders:" + minute).digest("hex");
  const header = `Bearer v1.${minute}.${mac}`;
  const parsed = reminderSignature(header, minute * 60000);
  assert.ok(parsed);
  assert.equal(validSignature(parsed, key), true);
  assert.equal(validSignature(parsed, "different"), false);
  assert.equal(reminderSignature(header, (minute + 3) * 60000), null);
  assert.equal(reminderSignature("Bearer " + key, minute * 60000), null);
});
