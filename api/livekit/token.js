import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const json = (statusCode, payload) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  },
  body: JSON.stringify(payload),
});

const base64url = (value) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value))
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

const safeEqual = (provided, expected) => {
  const a = Buffer.from(provided || "");
  const b = Buffer.from(expected || "");
  return a.length === b.length && timingSafeEqual(a, b);
};

export default async function handler(req, res) {
  if (req.method === "GET") {
    const configured = Boolean(
      process.env.LIVEKIT_URL &&
      process.env.LIVEKIT_API_KEY &&
      process.env.LIVEKIT_API_SECRET &&
      process.env.MEDCAST_STUDIO_PASSWORD
    );
    return res.status(configured ? 200 : 503).json({
      service: "med-cast-livekit-token",
      status: configured ? "configured" : "needs_environment",
      livekitConfigured: Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET),
      studioPasswordConfigured: Boolean(process.env.MEDCAST_STUDIO_PASSWORD),
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, MEDCAST_STUDIO_PASSWORD } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !MEDCAST_STUDIO_PASSWORD) {
    return res.status(503).json({ error: "LiveKit service is not fully configured." });
  }

  const suppliedPassword = req.headers["x-medcast-studio-password"];
  if (!safeEqual(typeof suppliedPassword === "string" ? suppliedPassword : "", MEDCAST_STUDIO_PASSWORD)) {
    return res.status(401).json({ error: "Studio authorization failed." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const room = typeof body?.room === "string" ? body.room.trim() : "";
  const identity = typeof body?.identity === "string" ? body.identity.trim() : "";
  const displayName = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : identity;

  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(room)) {
    return res.status(400).json({ error: "Room name must be 3–64 characters (letters, numbers, _ or -)." });
  }
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(identity)) {
    return res.status(400).json({ error: "Participant identity must be 3–64 characters (letters, numbers, _ or -)." });
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const claims = {
    iss: LIVEKIT_API_KEY,
    sub: identity,
    name: displayName || identity,
    nbf: now - 5,
    iat: now,
    exp: now + 10 * 60,
    jti: randomUUID(),
    video: {
      roomJoin: true,
      room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    },
  };

  const unsigned = base64url(header) + "." + base64url(claims);
  const signature = createHmac("sha256", LIVEKIT_API_SECRET).update(unsigned).digest("base64")
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");

  return res.status(200).json({
    serverUrl: LIVEKIT_URL.startsWith("wss://") ? LIVEKIT_URL : "wss://" + LIVEKIT_URL.replace(/^https?:\/\//, ""),
    token: unsigned + "." + signature,
    expiresAt: new Date((now + 10 * 60) * 1000).toISOString(),
    room,
    identity,
  });
}
