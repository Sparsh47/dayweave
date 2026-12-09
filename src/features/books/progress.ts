import { goalPercent } from "@/lib/progress";

export type ReadingUnit = "chapters" | "pages";
export type ReadingCounts = {
  readingUnit: string;
  readingTotal: number | null;
  readingCompleted: number;
};

export const maxReadingTotal = 2_147_483_647;

export function validateCounts(counts: ReadingCounts) {
  const { readingUnit, readingTotal, readingCompleted } = counts;
  if (readingUnit !== "chapters" && readingUnit !== "pages")
    throw new Error("Choose chapters or pages.");
  if (readingTotal !== null && (!Number.isInteger(readingTotal) || readingTotal < 1 || readingTotal > maxReadingTotal))
    throw new Error("Enter a positive whole number for the reading total.");
  if (!Number.isInteger(readingCompleted) || readingCompleted < 0 || readingCompleted > (readingTotal ?? 0))
    throw new Error("The number read must be between zero and the total.");
}

export function sameCounts(a: ReadingCounts, b: ReadingCounts) {
  return a.readingUnit === b.readingUnit && a.readingTotal === b.readingTotal && a.readingCompleted === b.readingCompleted;
}

export function trackedReading(completed: number, total: number, status: string) {
  let readingStatus = "Reading";
  if (completed === total) readingStatus = "Completed";
  else if (completed === 0 && status === "Queued") readingStatus = "Queued";
  return { progress: goalPercent(completed, total), status: readingStatus };
}

export function readingLabel(book: ReadingCounts & { progress: number }) {
  if (book.readingTotal === null) return book.progress + "% read";
  return book.readingCompleted + " of " + book.readingTotal + " " + book.readingUnit + " · " + book.progress + "%";
}
