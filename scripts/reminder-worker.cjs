// Compose scheduler. The hosted deployment uses Supabase Cron for the same job.
const { PrismaClient } = require("@prisma/client");
const { setTimeout: delay } = require("node:timers/promises");
const { createHmac } = require("node:crypto");
const db = new PrismaClient();

async function tick() {
  const subscriber = await db.pushSubscription.findFirst({ select: { id: true } });
  if (!subscriber) return;
  const scheduler = await db.reminderScheduler.findUniqueOrThrow({
    where: { id: 1 }, select: { secret: true },
  });
  const minute = Math.floor(Date.now() / 60000);
  const mac = createHmac("sha256", scheduler.secret).update("dayweave:reminders:" + minute).digest("hex");
  const response = await fetch("http://app:3000/api/reminders/dispatch", {
    method: "POST",
    headers: { Authorization: `Bearer v1.${minute}.${mac}` },
    redirect: "error",
    signal: AbortSignal.timeout(55000),
  });
  if (!response.ok) throw new Error("Dispatcher returned HTTP " + response.status);
}

async function run() {
  while (true) {
    try { await tick(); }
    catch (error) {
      // Subscription details and database credentials must stay out of the log.
      console.error("Reminder tick failed.", error.name);
    }
    await delay(60000 - Date.now() % 60000);
  }
}
run().catch(() => { process.exitCode = 1; });
