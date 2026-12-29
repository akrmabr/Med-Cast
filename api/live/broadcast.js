import { timingSafeEqual } from "node:crypto";
import { EgressClient, StreamOutput, StreamProtocol, EncodingOptionsPreset } from "livekit-server-sdk";

const ROOM = "medcast-program";
const HOSTS = {
  youtube: /(^|\.)youtube\.com$/,
  facebook: /(^|\.)facebook\.com$/,
  tiktok: /(^|\.)(tiktokcdn(-[a-z]+)?|tiktokv|tiktoklive)\.com$/,
};
const platformOf = (url) => {
  try {
    const u = new URL(url);
    if (!["rtmp:", "rtmps:"].includes(u.protocol) || u.username) return null;
    return Object.keys(HOSTS).find((k) => HOSTS[k].test(u.hostname)) || null;
  } catch { return null; }
};
const same = (a, b) => {
  const x = Buffer.from(a || ""), y = Buffer.from(b || "");
  return x.length === y.length && timingSafeEqual(x, y);
};
// EgressStatus: 0 starting, 1 active, 2 ending. StreamInfo status: 0 active, 1 finished, 2 failed.
const describe = (egress) => ({
  egressId: egress.egressId,
  state: ["connecting", "live", "stopping", "stopped", "failed", "stopped"][Number(egress.status)] || "failed",
  destinations: (egress.streamResults || []).map((s) => ({
    platform: platformOf(s.url),
    state: Number(s.status) === 2 ? "failed" : Number(s.status) === 1 ? "stopped" : Number(egress.status) === 1 ? "live" : "connecting",
  })),
});

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, MEDCAST_STUDIO_PASSWORD } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !MEDCAST_STUDIO_PASSWORD)
    return res.status(503).json({ error: "خدمة البث غير مهيأة على الخادم." });
  if (!same(req.headers["x-medcast-studio-password"], MEDCAST_STUDIO_PASSWORD))
    return res.status(401).json({ error: "كلمة مرور الاستوديو غير صحيحة." });

  let body = req.body;
  try { if (typeof body === "string") body = JSON.parse(body); } catch { body = null; }
  const client = new EgressClient(LIVEKIT_URL.trim().replace(/^ws/, "http"), LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

  try {
    const all = await client.listEgress({ roomName: ROOM });
    const active = all.filter((e) => Number(e.status) <= 2);

    if (body?.action === "status") {
      const found = active[0] || all.find((e) => e.egressId === body.egressId);
      return res.status(200).json(found ? describe(found) : { state: "disconnected", destinations: [] });
    }
    if (body?.action === "stop") {
      await Promise.all(active.filter((e) => Number(e.status) < 2).map((e) => client.stopEgress(e.egressId)));
      return res.status(200).json({ state: "stopped", destinations: [] });
    }
    if (body?.action !== "start") return res.status(400).json({ error: "طلب غير معروف." });
    if (active.length) return res.status(409).json({ error: "يوجد بث نشط بالفعل. أوقفه أولاً." });

    const urls = Array.isArray(body.urls) ? body.urls : [];
    const platforms = urls.map((u) => (typeof u === "string" && u.length < 2048 ? platformOf(u) : null));
    if (!urls.length || urls.length > 3 || platforms.includes(null) || new Set(platforms).size !== urls.length)
      return res.status(400).json({ error: "رابط بث غير صالح. استخدم رابط RTMP/RTMPS الرسمي لكل منصة." });

    // One encode, several RTMP outputs.
    const egress = await client.startParticipantEgress(
      ROOM, ROOM,
      { stream: new StreamOutput({ protocol: StreamProtocol.RTMP, urls }) },
      { encodingOptions: EncodingOptionsPreset.PORTRAIT_H264_720P_30 },
    );
    return res.status(200).json(describe(egress));
  } catch (error) {
    // Never log the request body or error message: either may contain stream keys.
    console.error("broadcast error", error?.name, error?.code);
    return res.status(502).json({ error: "رفض LiveKit العملية. تحقق من رصيد وحدود Egress في خطتك." });
  }
}
