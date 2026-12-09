BEGIN;

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderDelivery" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushIdentity" (
    "id" INTEGER NOT NULL,
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderScheduler" (
    "id" INTEGER NOT NULL,
    "secret" TEXT NOT NULL,

    CONSTRAINT "ReminderScheduler_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE INDEX "ReminderDelivery_state_leaseUntil_idx" ON "ReminderDelivery"("state", "leaseUntil");

-- CreateIndex
CREATE INDEX "ReminderDelivery_slotId_idx" ON "ReminderDelivery"("slotId");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderDelivery_subscriptionId_slotId_dueAt_key" ON "ReminderDelivery"("subscriptionId", "slotId", "dueAt");

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderDelivery" ADD CONSTRAINT "ReminderDelivery_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "PushSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderDelivery" ADD CONSTRAINT "ReminderDelivery_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "TimeSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "PushIdentity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReminderScheduler" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PushSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReminderDelivery" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "PushIdentity", "ReminderScheduler", "PushSubscription", "ReminderDelivery" FROM PUBLIC;

-- Supabase installs API roles with default table privileges. Keep push credentials
-- and job leases private even on installations that expose their public schema.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE "PushIdentity", "ReminderScheduler", "PushSubscription", "ReminderDelivery" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;

ALTER TABLE "PushIdentity" ADD CONSTRAINT "PushIdentity_singleton" CHECK ("id" = 1);
ALTER TABLE "ReminderScheduler" ADD CONSTRAINT "ReminderScheduler_singleton" CHECK ("id" = 1);
INSERT INTO "ReminderScheduler" ("id", "secret")
VALUES (1, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));

COMMIT;
