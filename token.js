import { timingSafeEqual } from "node:crypto";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

const safeEqual = (provided, expected) => {
  const a = Buffer.from(provided || "");
  const b = Buffer.from(expected || "");
  return a.length === b.length && timingSafeEqual(a, b);
};

const getLiveKitHost = (value) => {
  const trimmed = value.trim().replace(/\/$/, "");
  if (trimmed.startsWith("wss://")) return "https://" + trimmed.slice(6);
  if (trimmed.startsWith("ws://")) return "http://" + trimmed.slice(5);
  return trimmed;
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

  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, MEDCAST_STUDIO_PASSWORD, MEDCAST_GUEST_PASSWORD } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !MEDCAST_STUDIO_PASSWORD) {
    return res.status(503).json({ error: "LiveKit service is not fully configured." });
  }

  const suppliedPassword = req.headers["x-medcast-studio-password"];
  const supplied = typeof suppliedPassword === "string" ? suppliedPassword : "";
  const isHost = safeEqual(supplied, MEDCAST_STUDIO_PASSWORD);
  // Optional: guests can join a room without receiving the password that controls the broadcast.
  const isGuest = !isHost && Boolean(MEDCAST_GUEST_PASSWORD) && safeEqual(supplied, MEDCAST_GUEST_PASSWORD);
  if (!isHost && !isGuest) {
    return res.status(401).json({ error: "Studio authorization failed." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }

  // Authenticated diagnostic: asks LiveKit's own Room Service to validate the
  // configured API key/secret pair without returning credentials or a token.
  if (body?.diagnostic === true) {
    try {
      const host = getLiveKitHost(LIVEKIT_URL);
      const roomService = new RoomServiceClient(host, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
      await roomService.listRooms();
      return res.status(200).json({
        diagnostic: "passed",
        credentialsAccepted: true,
        message: "LiveKit accepted the configured API credentials.",
      });
    } catch (error) {
      console.error("LiveKit credential diagnostic failed:", {
        name: error?.name || "Error",
        code: error?.code || null,
      });
      return res.status(502).json({
        diagnostic: "failed",
        credentialsAccepted: false,
        message: "LiveKit rejected the credentials or the server URL could not be reached. Check that the API key and secret belong to the same LiveKit project.",
      });
    }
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

  if (isGuest && (room === "medcast-program" || !identity.startsWith("guest_"))) {
    return res.status(403).json({ error: "Guests cannot join the program room." });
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
      canPublishData: isHost,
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
