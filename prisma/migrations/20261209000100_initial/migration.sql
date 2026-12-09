CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Settings" (
    "userId" TEXT NOT NULL,
    "preferences" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Settings_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "Entity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "date" VARCHAR(10),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Entity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Activity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'circle',
    "color" TEXT NOT NULL DEFAULT '#39816B',
    "category" TEXT NOT NULL DEFAULT 'Personal',
    "target" INTEGER NOT NULL DEFAULT 20,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HabitLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "date" VARCHAR(10) NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "notes" JSONB NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HabitLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Book" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL DEFAULT '',
    "cover" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Reading',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" JSONB NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}',
    "layout" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Book_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BookHeading" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "level" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "parentId" TEXT,
    CONSTRAINT "BookHeading_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TaskRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Personal',
    "startDate" VARCHAR(10) NOT NULL,
    "startMinute" INTEGER,
    "duration" INTEGER NOT NULL DEFAULT 30,
    "recurrence" JSONB NOT NULL DEFAULT '{"type":"once"}',
    "activityId" TEXT,
    "bookId" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TaskRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TimeSlot" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleId" TEXT,
    "date" VARCHAR(10) NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Personal',
    "startMinute" INTEGER,
    "duration" INTEGER NOT NULL DEFAULT 30,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "notes" JSONB NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}',
    "activityId" TEXT,
    "bookId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TimeSlot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DayTemplate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "blocks" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DayTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EntityLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EntityLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

CREATE INDEX "Session_userId_idx" ON "Session" ("userId");

CREATE INDEX "Session_expiresAt_idx" ON "Session" ("expiresAt");

CREATE UNIQUE INDEX "Entity_userId_id_key" ON "Entity" ("userId", "id");

CREATE INDEX "Entity_userId_kind_idx" ON "Entity" ("userId", "kind");

CREATE INDEX "Entity_userId_date_idx" ON "Entity" ("userId", "date");

CREATE INDEX "Activity_userId_archived_position_idx" ON "Activity" ("userId", "archived", "position");

CREATE UNIQUE INDEX "HabitLog_activityId_date_key" ON "HabitLog" ("activityId", "date");

CREATE INDEX "HabitLog_userId_date_idx" ON "HabitLog" ("userId", "date");

CREATE INDEX "Book_userId_status_idx" ON "Book" ("userId", "status");

CREATE INDEX "BookHeading_bookId_position_idx" ON "BookHeading" ("bookId", "position");

CREATE INDEX "BookHeading_userId_idx" ON "BookHeading" ("userId");

CREATE INDEX "BookHeading_parentId_idx" ON "BookHeading" ("parentId");

CREATE INDEX "TaskRule_userId_startDate_archived_idx" ON "TaskRule" ("userId", "startDate", "archived");

CREATE INDEX "TaskRule_activityId_idx" ON "TaskRule" ("activityId");

CREATE INDEX "TaskRule_bookId_idx" ON "TaskRule" ("bookId");

CREATE UNIQUE INDEX "TimeSlot_ruleId_date_key" ON "TimeSlot" ("ruleId", "date");

CREATE INDEX "TimeSlot_userId_date_startMinute_idx" ON "TimeSlot" ("userId", "date", "startMinute");

CREATE INDEX "TimeSlot_activityId_idx" ON "TimeSlot" ("activityId");

CREATE INDEX "TimeSlot_bookId_idx" ON "TimeSlot" ("bookId");

CREATE INDEX "DayTemplate_userId_idx" ON "DayTemplate" ("userId");

CREATE UNIQUE INDEX "EntityLink_sourceId_targetId_origin_key" ON "EntityLink" ("sourceId", "targetId", "origin");

CREATE INDEX "EntityLink_userId_targetId_idx" ON "EntityLink" ("userId", "targetId");

CREATE INDEX "EntityLink_userId_sourceId_idx" ON "EntityLink" ("userId", "sourceId");

ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Settings" ADD CONSTRAINT "Settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Entity" ADD CONSTRAINT "Entity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Activity" ADD CONSTRAINT "Activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Activity" ADD CONSTRAINT "Activity_id_fkey" FOREIGN KEY ("id") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HabitLog" ADD CONSTRAINT "HabitLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HabitLog" ADD CONSTRAINT "HabitLog_id_fkey" FOREIGN KEY ("id") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HabitLog" ADD CONSTRAINT "HabitLog_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Book" ADD CONSTRAINT "Book_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Book" ADD CONSTRAINT "Book_id_fkey" FOREIGN KEY ("id") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BookHeading" ADD CONSTRAINT "BookHeading_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BookHeading" ADD CONSTRAINT "BookHeading_id_fkey" FOREIGN KEY ("id") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BookHeading" ADD CONSTRAINT "BookHeading_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BookHeading" ADD CONSTRAINT "BookHeading_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "BookHeading"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TaskRule" ADD CONSTRAINT "TaskRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TaskRule" ADD CONSTRAINT "TaskRule_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TaskRule" ADD CONSTRAINT "TaskRule_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_id_fkey" FOREIGN KEY ("id") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "TaskRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DayTemplate" ADD CONSTRAINT "DayTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EntityLink" ADD CONSTRAINT "EntityLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EntityLink" ADD CONSTRAINT "EntityLink_userId_sourceId_fkey" FOREIGN KEY ("userId", "sourceId") REFERENCES "Entity"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EntityLink" ADD CONSTRAINT "EntityLink_userId_targetId_fkey" FOREIGN KEY ("userId", "targetId") REFERENCES "Entity"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- PostgreSQL searches current titles and note text using this same expression.
CREATE INDEX "Entity_search_idx" ON "Entity" USING GIN
  (to_tsvector('simple', "title" || ' ' || "summary"));
CREATE UNIQUE INDEX "Entity_calendar_date_key" ON "Entity" ("userId", "date")
  WHERE "kind" = 'date';

ALTER TABLE "Entity" ADD CONSTRAINT "Entity_date_valid"
  CHECK (("kind" <> 'date' OR "date" IS NOT NULL)
    AND ("date" IS NULL OR ("date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "date"::date::text = "date")));
ALTER TABLE "HabitLog" ADD CONSTRAINT "HabitLog_date_valid"
  CHECK ("date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "date"::date::text = "date");
ALTER TABLE "Book" ADD CONSTRAINT "Book_progress_range" CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "BookHeading" ADD CONSTRAINT "BookHeading_level_range" CHECK ("level" BETWEEN 1 AND 3);
ALTER TABLE "TaskRule" ADD CONSTRAINT "TaskRule_start_date_valid"
  CHECK ("startDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "startDate"::date::text = "startDate");
ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_date_valid"
  CHECK ("date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "date"::date::text = "date");
ALTER TABLE "TaskRule" ADD CONSTRAINT "TaskRule_time_range"
  CHECK (("startMinute" IS NULL OR "startMinute" BETWEEN 0 AND 1439) AND "duration" BETWEEN 1 AND 1440);
ALTER TABLE "TimeSlot" ADD CONSTRAINT "TimeSlot_time_range"
  CHECK (("startMinute" IS NULL OR "startMinute" BETWEEN 0 AND 1439) AND "duration" BETWEEN 1 AND 1440);

-- Concrete row deletion also removes the search entry and all inbound/outbound links.
-- The reverse foreign keys handle deletion initiated from the registry.
CREATE FUNCTION remove_concrete_entity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "Entity" WHERE "id" = OLD."id" AND "userId" = OLD."userId";
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Activity_cleanup" AFTER DELETE ON "Activity" FOR EACH ROW EXECUTE FUNCTION remove_concrete_entity();
CREATE TRIGGER "HabitLog_cleanup" AFTER DELETE ON "HabitLog" FOR EACH ROW EXECUTE FUNCTION remove_concrete_entity();
CREATE TRIGGER "Book_cleanup" AFTER DELETE ON "Book" FOR EACH ROW EXECUTE FUNCTION remove_concrete_entity();
CREATE TRIGGER "BookHeading_cleanup" AFTER DELETE ON "BookHeading" FOR EACH ROW EXECUTE FUNCTION remove_concrete_entity();
CREATE TRIGGER "TimeSlot_cleanup" AFTER DELETE ON "TimeSlot" FOR EACH ROW EXECUTE FUNCTION remove_concrete_entity();
