import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to search this workspace." }, { status: 401 });
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 240);
  const items = await db.$queryRaw`
    SELECT id, kind, title, date, left(summary, 180) AS summary
    FROM "Entity"
    WHERE "userId" = ${user.id} AND (
      ${q} = '' OR
      to_tsvector('simple', title || ' ' || summary) @@ websearch_to_tsquery('simple', ${q}) OR
      strpos(lower(title), lower(${q})) > 0 OR date = ${q}
    )
    ORDER BY (lower(title) = lower(${q})) DESC, starts_with(lower(title), lower(${q})) DESC,
      ts_rank(to_tsvector('simple', title || ' ' || summary), websearch_to_tsquery('simple', ${q})) DESC,
      "updatedAt" DESC, id
    LIMIT 35`;
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
