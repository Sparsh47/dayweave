import { randomUUID } from "node:crypto";
import { parseISO, subDays } from "date-fns";
import type { Prisma } from "@prisma/client";
import { trackedReading } from "@/features/books/progress";
import { normalizeHeadings, outline, plainText, type DocNode } from "@/features/books/document";
import { dateKey, validDate } from "@/features/habits/calendar";
import { ensureDateEntity, setHabitCompletion } from "@/features/habits/server";
import { syncInlineLinks } from "@/features/links/server";
import { db } from "@/lib/db";

const habits = [
  { name: "Morning pages", category: "Creative", icon: "pen", color: "#ad714f", target: 24, daysAgo: [6, 5, 3, 2, 1, 0] },
  { name: "Move outdoors", category: "Movement", icon: "steps", color: "#387154", target: 20, daysAgo: [6, 4, 3, 2, 1, 0] },
  { name: "Read 20 pages", category: "Reading", icon: "book", color: "#6279a0", target: 24, daysAgo: [6, 5, 4, 2, 1] },
  { name: "Mindful pause", category: "Wellbeing", icon: "leaf", color: "#846f97", target: 21, daysAgo: [5, 3, 2, 1] },
];

const paragraph = (text: string): DocNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (level: number, text: string): DocNode => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const json = (doc: DocNode) => doc as Prisma.InputJsonValue;

export async function addSampleDay(userId: string, date: string) {
  if (!validDate(date)) throw new Error("Choose a valid calendar day.");
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"sample:" + userId}, 0))`;
    // Browsing dates creates empty date identities. Personal content always takes precedence.
    const occupied = await tx.entity.findFirst({ where: { userId, OR: [{ kind: { not: "date" } }, { summary: { not: "" } }] }, select: { id: true } })
      || await tx.taskRule.findFirst({ where: { userId }, select: { id: true } })
      || await tx.dayTemplate.findFirst({ where: { userId }, select: { id: true } })
      || await tx.entityLink.findFirst({ where: { userId }, select: { id: true } });
    if (occupied) return { created: false };

    const today = parseISO(date);
    const dayEntity = await ensureDateEntity(tx, userId, date);
    const activityIds: string[] = [];
    const todayLogs: string[] = [];
    for (const [position, habit] of habits.entries()) {
      const { daysAgo, ...fields } = habit;
      const entity = await tx.entity.create({ data: { userId, kind: "activity", title: fields.name, summary: fields.category } });
      await tx.activity.create({ data: { id: entity.id, userId, ...fields, position } });
      activityIds.push(entity.id);
      for (const offset of daysAgo) {
        const log = await setHabitCompletion(tx, userId, entity.id, dateKey(subDays(today, offset)), true);
        if (offset === 0) todayLogs[position] = log.id;
      }
    }

    const title = "The Art of Noticing";
    const author = "Rob Walker";
    const notes = normalizeHeadings({ type: "doc", content: [
      heading(1, "Practice noticing"),
      paragraph("I want to remember the details that usually disappear by lunchtime. A short walk and one sentence in my journal feels like a place to start."),
      heading(2, "Walk the familiar route"),
      { type: "summary", content: [{ type: "text", text: "Pick one street and notice what changes across repeated visits." }] },
      paragraph("On my way home I spotted a hand-painted house number behind a climbing vine. I have passed it dozens of times."),
      heading(2, "Keep a small collection"),
      paragraph("For a week, draw one shape found outdoors. Put the drawings side by side on Sunday."),
    ] }, randomUUID);
    const book = await tx.entity.create({ data: { userId, kind: "book", title, summary: author + " " + plainText(notes) } });
    await tx.book.create({ data: { id: book.id, userId, title, author, readingUnit: "pages", readingCompleted: 96, readingTotal: 256, ...trackedReading(96, 256, "Reading"), tags: ["Attention", "Creativity"], notes: json(notes) } });
    const headings = outline(notes);
    for (const { id, title, level, parentId, position, summary } of headings) {
      await tx.entity.create({ data: { id, userId, title, kind: "heading", summary } });
      await tx.bookHeading.create({ data: { id, userId, title, bookId: book.id, level, parentId, position, summary } });
    }

    const walk = headings[1];
    const observation: DocNode = { type: "doc", content: [{ type: "paragraph", content: [
      { type: "text", text: "Took the long way home and tried the idea in " },
      { type: "wikilink", attrs: { id: walk.id, label: walk.title } },
      { type: "text", text: ". Sketched the vine-covered house number in my notebook." },
    ] }] };
    const logId = todayLogs[1];
    await tx.habitLog.update({ where: { id: logId }, data: { notes: json(observation) } });
    await tx.entity.update({ where: { id: logId }, data: { summary: plainText(observation) } });
    await syncInlineLinks(tx, userId, logId, observation);

    const blocks = [
      { title: "Morning pages", category: "Creative", startMinute: 450, duration: 30, done: true, activityId: activityIds[0], bookId: null },
      { title: "Walk the familiar route", category: "Movement", startMinute: 510, duration: 30, done: true, activityId: activityIds[1], bookId: null },
      { title: "Studio focus", category: "Deep work", startMinute: 600, duration: 90, done: false, activityId: null, bookId: null },
      { title: "Read and annotate", category: "Reading", startMinute: 990, duration: 30, done: false, activityId: activityIds[2], bookId: book.id },
      { title: "Evening reflection", category: "Wellbeing", startMinute: 1230, duration: 30, done: false, activityId: activityIds[3], bookId: null },
    ];
    for (const { done, ...block } of blocks) {
      const rule = await tx.taskRule.create({ data: { userId, startDate: date, ...block, recurrence: { type: "once" } } });
      const entity = await tx.entity.create({ data: { userId, kind: "slot", date, title: block.title, summary: block.category } });
      await tx.timeSlot.create({ data: { id: entity.id, userId, ruleId: rule.id, date, ...block, done } });
      const targets = [dayEntity.id, block.activityId, block.bookId].filter((id): id is string => Boolean(id));
      await tx.entityLink.createMany({ data: targets.map(targetId => ({ userId, sourceId: entity.id, targetId, origin: "schedule" })) });
    }
    return { created: true };
  }, { timeout: 30_000 });
}
