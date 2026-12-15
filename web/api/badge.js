// GET /badge/<g1 address> -> an SVG badge with that address's Gild work record,
// read live from the gild/v2 realm on Onyx. For READMEs and profiles:
//   [![Gild](https://gild.bar/badge/g1...)](https://gild.bar/app#/u/g1...)

// ?net=mainnet or ?net=testnet picks the network; DEFAULT_NETWORK otherwise.
const DEFAULT_NETWORK = "mainnet"; // mainnet since Dec 14, 2026; ?net=testnet switches to Onyx
const RPCS = { mainnet: "https://rpc.gno.land:443", testnet: "https://rpc.onyx.testnets.gno.land:443" };
const BOARD = "gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2";
const ADDR_RE = /^g1[02-9ac-hj-np-z]{38}$/;

async function profile(addr, RPC) {
  const data = Buffer.from(`${BOARD}.ProfileJSON("${addr}")`).toString("base64");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data } }),
      signal: ctrl.signal,
    });
    const j = await res.json();
    const rb = j.result.response.ResponseBase;
    if (rb.Error) throw new Error("query failed");
    const out = Buffer.from(rb.Data || "", "base64").toString("utf8").trim();
    const m = out.match(/^\("([\s\S]*)" string\)$/);
    if (!m) throw new Error("unexpected response");
    return JSON.parse(JSON.parse(`"${m[1]}"`));
  } finally {
    clearTimeout(timer);
  }
}

const gnot = (u) => {
  const v = Number(u) / 1e6;
  return v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10);
};

// Approximate Verdana 11px widths, so the badge fits its text without a font.
const textWidth = (s) => [...s].reduce((w, c) => w + (/[il.·|]/.test(c) ? 3.5 : /[mwMW]/.test(c) ? 9.5 : /[A-Z0-9]/.test(c) ? 7.5 : 6.6), 0);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function svg(label, value, color) {
  const lw = Math.round(textWidth(label) + 28); // room for the mark
  const vw = Math.round(textWidth(value) + 16);
  const w = lw + vw;
  const title = esc(`${label}: ${value}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${title}"><title>${title}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="20" rx="4"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#0B0B0C"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><rect width="${w}" height="20" fill="url(#s)"/></g>
<path d="M14.2 6.2a4.6 4.6 0 1 0 1.1 4.3h-3.2" fill="none" stroke="#D1A64F" stroke-width="1.8" stroke-linecap="round"/>
<g fill="#fff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" text-rendering="geometricPrecision">
<text x="22" y="14" fill="#E8C877">${esc(label)}</text>
<text x="${lw + 8}" y="15" fill="#010101" fill-opacity=".3">${esc(value)}</text>
<text x="${lw + 8}" y="14">${esc(value)}</text></g></svg>`;
}

async function handler(req, res) {
  const addr = String(req.query.addr || "").trim();
  const net = RPCS[req.query.net] ? req.query.net : DEFAULT_NETWORK;
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (!ADDR_RE.test(addr)) {
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(400).send(svg("gild", "not a g1 address", "#9A9AA0"));
    return;
  }
  try {
    const p = await profile(addr, RPCS[net]);
    const done = Number(p.completed || 0);
    const verified = Number(p.verified || 0);
    const value = done === 0
      ? "no paid work yet"
      : `${done} task${done === 1 ? "" : "s"} · ${gnot(p.earned)} GNOT${verified ? ` · ${verified} verified` : ""}`;
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300, stale-while-revalidate=86400");
    res.status(200).send(svg("gild", value, done ? "#8A6A1F" : "#6B6B70"));
  } catch {
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
    res.status(200).send(svg("gild", "record unavailable", "#9A9AA0"));
  }
}

module.exports = handler;
module.exports.svg = svg;
