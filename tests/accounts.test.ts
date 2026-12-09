import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

const database = process.env.DAYWEAVE_TEST_POSTGRES_URL;
test("new accounts have independent identities, workspaces and sign-in credentials", {
  skip: !database && "Set DAYWEAVE_TEST_POSTGRES_URL for database integration tests.",
}, async () => {
  const schema = "dayweave_accounts_" + randomUUID().replaceAll("-", "");
  const url = new URL(database!);
  url.searchParams.set("schema", schema);
  const admin = new PrismaClient({ datasourceUrl: database });
  await admin.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
  process.env.DATABASE_URL = url.href;
  process.env.SINGLE_USER_MODE = "false";
  const { db } = await import("../src/lib/db");
  try {
    execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"]);
    const { registerAccount, verifyLogin } = await import("../src/lib/auth");
    const { bookAction } = await import("../src/features/books/server");
    const { snapshot } = await import("../src/lib/snapshot");
    const password = randomUUID();
    const legacy = await db.user.create({ data: { email: "local@dayweave.invalid", passwordHash: "local-mode" } });
    await bookAction(legacy.id, "book.create", { title: "Owner journal" });
    assert.equal(await registerAccount("friend@example.test", password, false), null);
    const owner = await registerAccount("owner@example.test", password, true);
    assert.equal(owner?.id, legacy.id);
    const friendPassword = randomUUID();
    const attempts = await Promise.all([1, 2].map(() => registerAccount("friend@example.test", friendPassword, false)));
    const friends = attempts.filter(account => account !== null);
    assert.equal(friends.length, 1);
    const friend = friends[0];
    assert.notEqual(friend.id, owner!.id);
    assert.deepEqual((await snapshot(friend.id, "2026-12-09")).books, []);
    await bookAction(friend.id, "book.create", { title: "Friend journal" });
    for (const [id, title] of [[owner!.id, "Owner journal"], [friend.id, "Friend journal"]]) {
      assert.deepEqual((await snapshot(id, "2026-12-09")).books.map(book => book.title), [title]);
    }
    assert.equal((await verifyLogin(owner!.email, password))?.id, owner!.id);
    assert.equal((await verifyLogin(friend.email, friendPassword))?.id, friend.id);
    assert.equal(await verifyLogin(owner!.email, friendPassword), null);
  } finally {
    await db.$disconnect();
    await admin.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE');
    await admin.$disconnect();
  }
});
