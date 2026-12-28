import { timingSafeEqual } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";

const safeEqual = (provided, expected) => {
  const a = Buffer.from(provided || "");
  const b = Buffer.from(expected || "");
  return a.length === b.length && timingSafeEqual(a, b);
};

export default async function handler(req, res) {
  if (req.method === "GET") {
    const livekitConfigured = Boolean(
      process.env.LIVEKIT_URL &&
      process.env.LIVEKIT_API_KEY &&
      process.env.LIVEKIT_API_SECRET
    );
    const studioPasswordConfigured = Boolean(process.env.MEDCAST_STUDIO_PASSWORD);
    const configured = livekitConfigured && studioPasswordConfigured;
    return res.status(configured ? 200 : 503).json({
      service: "med-cast-livekit-token",
      status: configured ? "configured" : "needs_environment",
      livekitConfigured,
      studioPasswordConfigured,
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

  try {
    const accessToken = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity,
      name: displayName || identity,
      ttl: "10m",
    });
    accessToken.addGrant({
      roomJoin: true,
      room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await accessToken.toJwt();
    const serverUrl = LIVEKIT_URL.startsWith("wss://")
      ? LIVEKIT_URL
      : "wss://" + LIVEKIT_URL.replace("https://", "").replace("http://", "");

    return res.status(200).json({
      serverUrl,
      token,
      room,
      identity,
    });
  } catch (error) {
    console.error("LiveKit token generation failed:", error);
    return res.status(500).json({ error: "Could not generate a LiveKit access token." });
  }
}
