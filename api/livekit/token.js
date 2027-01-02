import { createHmac, timingSafeEqual } from "node:crypto";
import * as livekit from "livekit-server-sdk";

const { AccessToken, RoomServiceClient } = livekit;
// 2 is the protocol number for a microphone, used if this SDK version does not export the enum.
const MICROPHONE = livekit.TrackSource?.MICROPHONE ?? 2;

const safeEqual = (provided, expected) => {
  const a = Buffer.from(provided || "");
  const b = Buffer.from(expected || "");
  return a.length === b.length && timingSafeEqual(a, b);
};

// Guest invitations are signed with a key derived from the LiveKit secret, so no new setting is needed.
const INVITE_HOURS = 6;
const sign = (value, purpose = "medcast-invite:") => createHmac("sha256", process.env.LIVEKIT_API_SECRET).update(purpose + value).digest("base64url");
// Signed separately, so an audience link can never be turned into a guest link.
const AUDIENCE = "medcast-audience:";
const toSocketUrl = (url) => (url.startsWith("wss://") ? url : "wss://" + url.replace("https://", "").replace("http://", ""));

// A valid link gives one room and no control over it. Guests may speak; the audience only listens until the host allows it.
async function joinWithInvite(body, res) {
  const audience = typeof body.watch === "string";
  const [room = "", expires = "", key = "", signature = ""] = String(audience ? body.watch : body.join).split(".");
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(room) || room === "medcast-program" || !safeEqual(signature, sign(room + "." + expires + "." + key, audience ? AUDIENCE : undefined))) {
    return res.status(401).json({ error: "رابط الدعوة غير صحيح. اطلب من المضيف رابطاً جديداً." });
  }
  if (!(Number(expires) > Date.now() / 1000)) {
    return res.status(401).json({ error: "انتهت صلاحية رابط الدعوة. اطلب من المضيف رابطاً جديداً." });
  }
  const identity = typeof body.identity === "string" ? body.identity.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  if (!(audience ? /^aud_[a-zA-Z0-9_-]{3,58}$/ : /^guest_[a-zA-Z0-9_-]{3,58}$/).test(identity) || !name) {
    return res.status(400).json({ error: "اكتب اسمك أولاً." });
  }
  // A link works only while the host is in the room and has not stopped it.
  const rooms = roomService();
  const present = await rooms.listParticipants(room).catch(() => []);
  if (!present.some((person) => person.identity.startsWith("host_"))) {
    return res.status(403).json({ error: "المضيف ليس في الغرفة الآن. انتظر حتى يبدأها ثم حاول مرة أخرى." });
  }
  const [current] = await rooms.listRooms([room]);
  let links = {};
  try { links = JSON.parse(current?.metadata || "{}"); } catch { links = {}; }
  if (!key || links[audience ? "watch" : "guest"] !== key) {
    return res.status(403).json({ error: "أوقف المضيف هذا الرابط. اطلب منه رابطاً جديداً." });
  }
  const accessToken = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { identity, name, ttl: "10m" });
  accessToken.addGrant({ roomJoin: true, room, canPublish: !audience, canPublishSources: [MICROPHONE], canSubscribe: true, canPublishData: true });
  return res.status(200).json({ serverUrl: toSocketUrl(process.env.LIVEKIT_URL), token: await accessToken.toJwt(), room, identity });
}

const getLiveKitHost = (value) => {
  const trimmed = value.trim().replace(/\/$/, "");
  if (trimmed.startsWith("wss://")) return "https://" + trimmed.slice(6);
  if (trimmed.startsWith("ws://")) return "http://" + trimmed.slice(5);
  return trimmed;
};

const roomService = () => new RoomServiceClient(getLiveKitHost(process.env.LIVEKIT_URL), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
const linkKey = (value) => (typeof value === "string" && /^[a-zA-Z0-9]{8,40}$/.test(value) ? value : "");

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

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (typeof body?.join === "string" || typeof body?.watch === "string") {
    try { return await joinWithInvite(body, res); }
    catch (error) {
      console.error("LiveKit guest token failed:", error?.name || "Error");
      return res.status(500).json({ error: "تعذر إصدار دخول الضيف." });
    }
  }

  const suppliedPassword = req.headers["x-medcast-studio-password"];
  const supplied = typeof suppliedPassword === "string" ? suppliedPassword : "";
  const isHost = safeEqual(supplied, MEDCAST_STUDIO_PASSWORD);
  // Optional: guests can join a room without receiving the password that controls the broadcast.
  const isGuest = !isHost && Boolean(MEDCAST_GUEST_PASSWORD) && safeEqual(supplied, MEDCAST_GUEST_PASSWORD);
  if (!isHost && !isGuest) {
    return res.status(401).json({ error: "Studio authorization failed." });
  }

  // Only the studio password can allow a listener to speak, silence them or remove someone.
  if (body?.moderate) {
    const target = typeof body.identity === "string" ? body.identity : "";
    const where = typeof body.room === "string" ? body.room : "";
    if (!isHost) return res.status(403).json({ error: "Only the studio host can manage the room." });
    if (!/^(guest|aud)_[a-zA-Z0-9_-]{3,58}$/.test(target) || !/^[a-zA-Z0-9_-]{3,64}$/.test(where)) {
      return res.status(400).json({ error: "Invalid participant." });
    }
    try {
      const rooms = new RoomServiceClient(getLiveKitHost(process.env.LIVEKIT_URL), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
      if (body.moderate === "remove") await rooms.removeParticipant(where, target);
      else await rooms.updateParticipant(where, target, undefined, { canSubscribe: true, canPublishData: true, canPublish: body.moderate === "allow", canPublishSources: [MICROPHONE] });
      return res.status(200).json({ done: true });
    } catch (error) {
      console.error("LiveKit moderation failed:", error?.name || "Error");
      return res.status(502).json({ error: "تعذر تنفيذ الأمر." });
    }
  }

  // The host records which links are open right now.
  if (body?.links) {
    const where = typeof body.room === "string" ? body.room.trim() : "";
    if (!isHost) return res.status(403).json({ error: "Only the studio host can manage the room." });
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(where)) return res.status(400).json({ error: "Invalid room name." });
    try {
      await roomService().updateRoomMetadata(where, JSON.stringify({ guest: linkKey(body.links.guest), watch: linkKey(body.links.watch) }));
      return res.status(200).json({ done: true });
    } catch (error) {
      console.error("LiveKit link update failed:", error?.name || "Error");
      return res.status(502).json({ error: "تعذر تغيير الرابط." });
    }
  }

  // Only the studio password can create invitations.
  if (body?.invite === true) {
    const invited = typeof body.room === "string" ? body.room.trim() : "";
    if (!isHost) return res.status(403).json({ error: "Only the studio host can invite guests." });
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(invited) || invited === "medcast-program") {
      return res.status(400).json({ error: "Invalid room name." });
    }
    const expires = Math.floor(Date.now() / 1000) + INVITE_HOURS * 3600;
    // A stopped link gets a key that matches nothing.
    const guestValue = invited + "." + expires + "." + (linkKey(body.keys?.guest) || "stopped");
    const watchValue = invited + "." + expires + "." + (linkKey(body.keys?.watch) || "stopped");
    return res.status(200).json({ invite: guestValue + "." + sign(guestValue), watch: watchValue + "." + sign(watchValue, AUDIENCE), expiresAt: expires });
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
