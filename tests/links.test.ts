import { test } from "node:test";
import assert from "node:assert/strict";
import { rankEntityOptions, type EntityOption } from "../src/features/links/options";

const day: EntityOption = { id: "leap-day", kind: "date", date: "2028-02-29", title: "Tuesday, February 29, 2028" };
const logs = Array.from({ length: 40 }, (_, i) => ({ id: "log" + i, kind: "log", date: day.date, title: "Reading " + i }));

test("typing an exact ISO date prioritizes its stable calendar ID over that day's logs", () => {
  const results = rankEntityOptions([...logs, day], day.date!, logs.slice(0, 35));
  assert.equal(results[0].id, day.id);
  assert.equal(results.filter(result => result.id === day.id).length, 1);
  assert.equal(results.length, 35);
});

test("a date cannot resolve to a synthetic link to itself", () => {
  const results = rankEntityOptions([day, ...logs], day.date!, [], day.id);
  assert.ok(results.every(option => option.kind !== "date"));
});

test("an unvisited civil date is offered only when the date really exists", () => {
  assert.equal(rankEntityOptions([], "2028-02-29", [])[0].date, "2028-02-29");
  assert.deepEqual(rankEntityOptions([], "2027-02-29", []), []);
});
