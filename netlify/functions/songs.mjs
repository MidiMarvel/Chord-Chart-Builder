// Private song storage for Chord Chart Builder.
// Songs are kept in Netlify Blobs. Every request must carry the passcode
// that is set in Netlify as the environment variable APP_PASSCODE.
import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual } from "node:crypto";

const MAX = 900_000, TRIES = 12, WINDOW = 15 * 60_000;
const good = (id) => typeof id === "string" && /^[\w-]{1,80}$/.test(id);
const sha = (t) => createHash("sha256").update(t).digest();
const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req, context) => {
  const code = (process.env.APP_PASSCODE || "").trim();
  if (code.length < 6) return reply({ error: "setup" }, 503);
  const guard = getStore({ name: "guard", consistency: "strong" });
  const who = sha(String(context?.ip || "unknown")).toString("hex").slice(0, 32);
  let miss = await guard.get(who, { type: "json" });
  if (miss && Date.now() - miss.at > WINDOW) miss = null;
  if (miss && miss.n >= TRIES) return reply({ error: "wait" }, 429);
  let given = "";
  try { given = decodeURIComponent(req.headers.get("x-passcode") || "").trim(); } catch {}
  if (!timingSafeEqual(sha(given), sha(code))) {
    if (given) await guard.setJSON(who, { n: (miss?.n || 0) + 1, at: Date.now() });
    return reply({ error: "passcode" }, 401);
  }
  if (miss) await guard.delete(who);

  const songs = getStore({ name: "songs", consistency: "strong" });
  if (req.method === "GET") {
    const { blobs } = await songs.list();
    return reply({ songs: blobs.map((b) => [b.key, b.etag]) });
  }
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  const text = await req.text();
  if (text.length > MAX) return reply({ error: "size" }, 413);
  let q;
  try { q = JSON.parse(text); } catch { return reply({ error: "body" }, 400); }

  if (q.do === "get" && Array.isArray(q.ids) && q.ids.length <= 40 && q.ids.every(good)) {
    const list = await Promise.all(q.ids.map(async (id) => [id, await songs.get(id, { type: "json" })]));
    return reply({ songs: list.filter((x) => x[1]) });
  }
  if (q.do === "set" && good(q.id) && q.data && typeof q.data.json === "string") {
    const { title, key, up, json } = q.data;
    await songs.setJSON(q.id, { title: String(title ?? ""), key: String(key ?? ""), up: Number(up) || 0, json });
    return reply({ ok: true });
  }
  if (q.do === "delete" && good(q.id)) {
    const old = await songs.get(q.id, { type: "json" });
    if (old) await getStore({ name: "deleted-songs", consistency: "strong" }).setJSON(q.id, old);
    await songs.delete(q.id);
    return reply({ ok: true });
  }
  return reply({ error: "request" }, 400);
};

export const config = { path: "/api/songs" };
