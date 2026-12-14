import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  const id = params.get("id");
  if (!id || id.length > 4096) return new Response(null, { status: 400 });
  const headers = { "Cache-Control": "private, no-store" };
  const where = { id, userId: user.id };
  const select = { notes: true };
  if (kind === "journal") {
    const day = await db.entity.findFirst({ where: { ...where, kind: "date" }, select: { summary: true } });
    return day ? Response.json(day, { headers }) : new Response(null, { status: 404 });
  }
  if (kind === "cover") {
    const book = await db.book.findFirst({
      where: { ...where, id: Buffer.from(id, "hex").toString("utf8") },
      select: { cover: true },
    });
    const image = /^data:(image\/(?:png|jpeg|webp|gif));base64,([a-z\d+/=]+)$/i.exec(book?.cover || "");
    if (!image) return new Response(null, { status: 404 });
    return new Response(Buffer.from(image[2], "base64"), {
      headers: { ...headers, "Content-Type": image[1], "X-Content-Type-Options": "nosniff" },
    });
  }
  let document;
  switch (kind) {
    case "book": document = await db.book.findFirst({ where, select }); break;
    case "log": document = await db.habitLog.findFirst({ where, select }); break;
    case "slot": document = await db.timeSlot.findFirst({ where, select }); break;
    default: return new Response(null, { status: 400 });
  }
  if (!document) return new Response(null, { status: 404 });
  return Response.json(document, { headers });
}
