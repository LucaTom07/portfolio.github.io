// Sends a "someone scored" push to every subscribed player (except the person who scored).
// KEEP THIS FILE PRIVATE: it holds the push private key. Never post it publicly.
const crypto = require("crypto");
const LEGACY = "CAMBER15";
const API_KEY = "AIzaSyDhIcl2ROzHy_Azu-rJhNRsk43_j2ZitoI";
let idTok = "", idExp = 0;
async function fx(u, o) {
  if (!idTok || Date.now() > idExp - 60000) {
    const j = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }) })).json();
    idTok = j.idToken; idExp = Date.now() + (+j.expiresIn || 3600) * 1000;
  }
  return fetch(u + (u.includes("?") ? "&" : "?") + "auth=" + idTok, o);
}
const DB = "https://binbandits-c4250-default-rtdb.europe-west1.firebasedatabase.app/";
const VAPID_PUBLIC = "BJKcN3B3vUdQqxnBcD1lIduH39sul11PtJ1pO4GhDu4xu23qkfRABdRZZAbVcKhfbW4sBH3jF-jSI1p5HcQGlZ4";
const VAPID_PRIVATE = { kty: "EC", crv: "P-256", x: "kpw3cHe9R1CrGcFwPWUh24ff2y6XXU-0nWk7gaEO7jE", y: "u23qkfRABdRZZAbVcKhfbW4sBH3jF-jSI1p5HcQGlZ4", d: "YFDF-x72YlP99P1xNtdzenc3kG2FvcTsnXgZCcj5ifI" };
const PUSH_HOSTS = /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

const b64 = o => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function vapidToken(aud, sub) {
  const data = b64({ typ: "JWT", alg: "ES256" }) + "." + b64({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub });
  const sig = crypto.sign("sha256", Buffer.from(data), { key: crypto.createPrivateKey({ key: VAPID_PRIVATE, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return data + "." + sig.toString("base64url");
}
exports.handler = async event => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "POST only" };
  let b = {}; try { b = JSON.parse(event.body || "{}"); } catch (e) {}
  const room = String(b.room || ""), base = room && room !== LEGACY && /^[A-Z0-9]{3,12}$/.test(room) ? `${DB}/rooms/${room}` : DB;
  const ID = /^\d{13}_[a-z0-9]{1,6}$/, type = b.type || "proof", id = String(b.id || b.proofId || ""), pid = String(b.pid || "");
  let text = "", only = "", me = "";
  if (type === "week" || type === "rota") {
    const W = Number(b.w); if (!Number.isInteger(W)) return { statusCode: 400, body: "bad week" };
    const meta = (await (await fx(`${base}/meta.json`)).json()) || {}, mk = type === "week" ? "pushWeek" : "pushRota", stamp = type === "week" ? W : new Date().toISOString().slice(0, 10);
    if (meta[mk] === stamp) return { statusCode: 200, body: "already sent" };
    if (type === "rota") {
      const d = await (await fx(`${base}/duty/${W}.json`)).json();
      if (!d || d.done) return { statusCode: 200, body: "nothing to send" };
      only = String(d.name).trim().toLowerCase(); text = `🗑️ Bin duty reminder: it’s your turn, ${d.name}! +50 if you do it, −50 if you skip.`;
    } else text = "🎁 New week! Open Bin Bandits to pick your bonus and claim any prize.";
    await fx(`${base}/meta.json`, { method: "PATCH", body: JSON.stringify({ [mk]: stamp }) });
  } else {
    if (!["proof", "bounty", "comment"].includes(type) || !ID.test(id) || (type === "comment" && !ID.test(pid))) return { statusCode: 400, body: "bad id" };
    const path = type === "bounty" ? `bounties/${id}` : type === "comment" ? `comments/${pid}/${id}` : `proofs/${id}`;
    const rec = await (await fx(`${base}/${path}.json`)).json();
    if (!rec || rec.removed || rec.notified || Date.now() - rec.ts > 180000) return { statusCode: 200, body: "nothing to send" };
    await fx(`${base}/${path}.json`, { method: "PATCH", body: JSON.stringify({ notified: true }) });
    const actor = rec.user || rec.by || rec.u || "Someone"; me = String(actor).trim().toLowerCase();
    text = type === "bounty" ? `${actor} posted a bounty: ${rec.title} (+${rec.pts})` : type === "comment" ? `${actor} commented: ${String(rec.t).slice(0, 80)}` : `${actor} did: ${rec.label || "a chore"} (+${rec.each ?? 100})`;
  }
  await fx(`${base}/notif/latest.json`, { method: "PUT", body: JSON.stringify({ body: text, ts: Date.now() }) });
  const subs = (await (await fx(`${base}/push.json`)).json()) || {};
  const subject = "https://" + (event.headers.host || "example.netlify.app");
  const codes = await Promise.all(Object.entries(subs).map(async ([k, s]) => {
    try {
      const nm = String(s && s.name || "").trim().toLowerCase();
      if (!s || (me && nm === me) || (only && nm !== only)) return "skip";
      const u = new URL(s.endpoint);
      if (u.protocol !== "https:" || !PUSH_HOSTS.test(u.hostname)) return "blocked";
      const r = await fetch(s.endpoint, { method: "POST", headers: { Authorization: `vapid t=${vapidToken(u.origin, subject)}, k=${VAPID_PUBLIC}`, TTL: "86400", Urgency: "normal" } });
      if (r.status === 404 || r.status === 410) await fx(`${base}/push/${k}.json`, { method: "DELETE" });
      return r.status;
    } catch (e) { return "error"; }
  }));
  return { statusCode: 200, body: JSON.stringify({ results: codes }) };
};
