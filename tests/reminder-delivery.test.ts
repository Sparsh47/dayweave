import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

// Opt in with a local test PostgreSQL URL. Each run provisions its own schema.
// The injected transport records deliveries without contacting a push provider.
const testDatabase = process.env.DAYWEAVE_TEST_POSTGRES_URL;
test("recurring reminders are isolated, deduplicated, retried and retired in PostgreSQL", {
  skip: !testDatabase && "Set DAYWEAVE_TEST_POSTGRES_URL to run this database integration test.",
}, async () => {
  const schema = "dayweave_push_test_" + randomUUID().replaceAll("-", "");
  const database = new URL(testDatabase!);
  database.searchParams.set("schema", schema);
  const admin = new PrismaClient({ datasourceUrl: testDatabase });
  const previous = process.env.DATABASE_URL;
  await admin.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
  process.env.DATABASE_URL = database.href;
  const { db } = await import("../src/lib/db");
  try {
    await promisify(execFile)(process.execPath, [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"]);
    const { dispatchReminders } = await import("../src/features/reminders/dispatch");
    const owners = await Promise.all(["one","two"].map(name =>
      db.user.create({data:{email:name+"@reminder.test",passwordHash:"unused"}})));
    const [owner,other] = owners;
    const devices = await Promise.all([owner,owner,other].map((user,i) =>
      db.pushSubscription.create({data:{userId:user.id,endpoint:"https://push.example.invalid/device-"+i,
        timezone:"Asia/Kolkata",p256dh:"unused-by-fake",auth:"unused-by-fake"}})));
    const day = "2030-06-03";
    const rule = await db.taskRule.create({data:{userId:owner.id,startDate:"2030-06-01",title:"Read at midnight",
      category:"Study",duration:30,startMinute:0,recurrence:{type:"daily"}}});
    for (const [title, startMinute, done] of [["Finished",0,true],["Flexible",null,false],["Later",90,false]] as const) {
      const entity = await db.entity.create({data:{userId:owner.id,kind:"slot",title,date:day}});
      await db.timeSlot.create({data:{userId:owner.id,id:entity.id,title,startMinute,done,date:day,duration:30}});
    }
    // 23:50 on the prior local date. Tomorrow's recurring slot has never been opened.
    let instant = new Date("2030-06-02T18:20:00.000Z");
    const now = () => instant;
    const sends: {endpoint:string;url:string;ttl:number;title:string}[] = [];
    const send = async (device:{endpoint:string},message:{url:string;title:string},ttl:number) => {
      sends.push({endpoint:device.endpoint,url:message.url,title:message.title,ttl});
      await new Promise(resolve => setTimeout(resolve,15));
    };
    await Promise.all([1,2,3].map(()=>dispatchReminders({now,send})));
    const slot = await db.timeSlot.findFirstOrThrow({where:{userId:owner.id,ruleId:rule.id,date:day}});
    assert.deepEqual(sends.map(m=>m.endpoint).sort(),devices.slice(0,2).map(d=>d.endpoint).sort());
    for (const sent of sends) {
      assert.equal(sent.title,"Read at midnight");
      assert.equal(sent.ttl,600);
      assert.equal(new URL(sent.url,"https://example.invalid").searchParams.get("item"),slot.id);
    }
    assert.equal(await db.reminderDelivery.count({where:{state:"sent"}}),2);
    assert.equal((await dispatchReminders({now,send})).sent,0);
    await db.pushSubscription.delete({where:{id:devices[1].id}});
    instant = new Date("2030-06-02T18:30:00Z");
    const due = await db.entity.create({data:{userId:owner.id,title:"Retry example",date:day,kind:"slot"}});
    await db.timeSlot.create({data:{userId:owner.id,id:due.id,title:"Retry example",date:day,startMinute:8,duration:30}});
    let attempts = 0;
    const failOnce = async () => { attempts++; if (attempts===1) throw Object.assign(new Error("Busy"),{statusCode:503}); };
    assert.equal((await dispatchReminders({now,send:failOnce})).retried,1);
    await dispatchReminders({now,send:failOnce});
    assert.equal(attempts,1);
    instant = new Date(instant.getTime()+31_000);
    assert.equal((await dispatchReminders({now,send:failOnce})).sent,1);
    assert.equal(attempts,2);
    // Reschedule the occurrence: its new instant has its own idempotency key.
    await db.timeSlot.update({where:{id:due.id},data:{startMinute:9}});
    assert.equal((await dispatchReminders({now,send})).sent,1);
    assert.equal((await dispatchReminders({now,send})).sent,0);
    // Suppress a retry if the owner has completed the task during the lease.
    await db.timeSlot.update({where:{id:due.id},data:{startMinute:7}});
    assert.equal((await dispatchReminders({now,send:async()=>{throw Object.assign(new Error("Busy"),{statusCode:503})}})).retried,1);
    await db.timeSlot.update({where:{id:due.id},data:{done:true}});
    instant = new Date(instant.getTime()+31_000);
    const cancelled = await dispatchReminders({now,send});
    assert.equal(cancelled.expired,1);
    assert.equal(cancelled.sent,0);
    // Only stale devices are removed. Other owners' devices remain registered.
    await db.timeSlot.update({where:{id:due.id},data:{done:false,startMinute:6}});
    await db.pushSubscription.create({data:{userId:owner.id,endpoint:"https://push.example.invalid/stale",
      timezone:"Asia/Kolkata",p256dh:"fake",auth:"fake"}});
    const stale = await dispatchReminders({now,send: async device=>{
      throw Object.assign(new Error("Gone"),{statusCode:device.endpoint===devices[0].endpoint?404:410});
    }});
    assert.equal(stale.removed,2);
    assert.deepEqual((await db.pushSubscription.findMany()).map(d=>d.id),[devices[2].id]);
    assert.equal(await db.reminderDelivery.count(),0);
  } finally {
    await db.$disconnect();
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
    await admin.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE');
    await admin.$disconnect();
  }
});
