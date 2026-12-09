-- Existing books keep their saved percentage until the reader supplies a total.
ALTER TABLE "Book"
  ADD COLUMN "readingUnit" TEXT NOT NULL DEFAULT 'chapters',
  ADD COLUMN "readingTotal" INTEGER,
  ADD COLUMN "readingCompleted" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "Book_reading_unit_check" CHECK ("readingUnit" IN ('chapters', 'pages')),
  ADD CONSTRAINT "Book_reading_counts_check" CHECK (
    "readingCompleted" >= 0 AND (
      ("readingTotal" IS NULL AND "readingCompleted" = 0) OR
      ("readingTotal" IS NOT NULL AND "readingTotal" > 0 AND "readingCompleted" <= "readingTotal")
    )
  );
