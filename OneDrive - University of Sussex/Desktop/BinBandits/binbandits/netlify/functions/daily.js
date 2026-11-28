// Runs once a day on a timer (see netlify.toml). Sends the bin-duty reminder and, on a new week, the "pick your bonus" push.
const { handler } = require("./notify");
const ROOMS = ["BINFLAT"]; // add the code of any other room that should get daily reminders, e.g. ["BINFLAT", "K7M2QX"]
exports.handler = async () => {
  const d = new Date(), W = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5 - 4) / 7);
  const host = (process.env.URL || "").replace(/^https?:\/\//, ""), out = [];
  for (const room of ROOMS) for (const type of ["week", "rota"]) out.push((await handler({ httpMethod: "POST", headers: { host }, body: JSON.stringify({ room, type, w: W }) })).body);
  return { statusCode: 200, body: JSON.stringify(out) };
};
