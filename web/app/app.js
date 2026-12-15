// Gild web app. Reads the realm over Gno RPC and writes through the Adena wallet.
// No backend: every number on screen comes from the chain.

// The app runs on one network at a time. DEFAULT_NETWORK picks it; anyone can
// override it with ?net=mainnet or ?net=testnet, which is remembered.
const NETWORKS = {
  mainnet: { key: "mainnet", chainId: "gnoland-1", name: "Gno.land", rpc: "https://rpc.gno.land:443", gnoweb: "https://gno.land", faucet: "", legacy: false, label: "Live on Gno.land mainnet." },
  testnet: { key: "testnet", chainId: "onyx-1", name: "Gno.land Onyx", rpc: "https://rpc.onyx.testnets.gno.land:443", gnoweb: "https://onyx.testnets.gno.land", faucet: "https://faucet.gno.land", legacy: true, label: "Live on the Gno.land testnet (Onyx). Test GNOT has no real value." },
};
const DEFAULT_NETWORK = "mainnet"; // mainnet since Dec 14, 2026; ?net=testnet switches to Onyx
const NET = (() => {
  let key = new URLSearchParams(location.search).get("net");
  // A link from a realm page on gnoweb opens the network that page is on, not
  // the one this browser used last (gno.land is mainnet, onyx.testnets is Onyx).
  if (!NETWORKS[key]) {
    try {
      const from = new URL(document.referrer).hostname;
      if (from === "gno.land") key = "mainnet";
      else if (from === "onyx.testnets.gno.land") key = "testnet";
    } catch {}
  }
  try {
    if (NETWORKS[key]) localStorage.setItem("gild.net", key);
    else key = localStorage.getItem("gild.net");
  } catch {}
  return NETWORKS[key] || NETWORKS[DEFAULT_NETWORK];
})();
const CHAIN_ID = NET.chainId;
const CHAIN_NAME = NET.name;
const RPC = NET.rpc;
const OWNER = "g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6";
const REALM = `gno.land/r/${OWNER}/gild/v0`; // the first board
const BOARD1 = `gno.land/r/${OWNER}/gild/v1`; // gated tasks and direct offers
const BOARD2 = `gno.land/r/${OWNER}/gild/v2`; // disputes, arbiters, verified record
const GRANTS = `gno.land/r/${OWNER}/grants/v0`; // builder grants gated on the Gild record
const GNOWEB_ROOT = `${NET.gnoweb}/r/${OWNER}`;
const BUILDERS = `gno.land/r/${OWNER}/builders/v0`;
const PROFILES_V1 = `gno.land/r/${OWNER}/builders/v1`;
const PROFILES_V2 = `gno.land/r/${OWNER}/builders/v2`;
const PROFILES_V3 = `gno.land/r/${OWNER}/builders/v3`; // reads work from gild/v2, so it counts every board
let PROFILES = PROFILES_V1; // switches to the newest live directory
const FAUCET = NET.faucet; // empty on mainnet: there is no faucet
const UGNOT = 1_000_000;
const MIN_REWARD = 1; // GNOT
const PAGE = 20;
const CATEGORIES = ["code", "docs", "design", "testing", "translation", "other"];
const STATUS = { open: "Open", taken: "In progress", in_review: "In review", paid: "Paid", refunded: "Refunded", disputed: "Disputed", split: "Split" };
const ADDR_RE = /^g1[02-9ac-hj-np-z]{38}$/;

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");

// ---------- chain reads ----------

function b64(s) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
function unb64(s) {
  const bin = atob(s || "");
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function abci(path, data) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path, data: b64(data) } }),
  });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.data || j.error.message);
  const rb = j.result.response.ResponseBase;
  if (rb.Error) throw new Error(firstLine(rb.Log) || "query failed");
  return unb64(rb.Data);
}

// qeval returns Go-formatted values such as ("{...}" string). Our JSON
// functions always return a string, so unwrap it and parse twice.
async function qjson(expr, pkg = REALM) {
  const out = (await abci("vm/qeval", `${pkg}.${expr}`)).trim();
  const m = out.match(/^\("([\s\S]*)" string\)$/);
  if (!m) throw new Error("unexpected chain response");
  return JSON.parse(JSON.parse(`"${m[1]}"`));
}

async function balanceOf(addr) {
  try {
    const out = await abci(`bank/balances/${addr}`, "");
    const m = out.match(/(\d+)ugnot/);
    return m ? Number(m[1]) : 0;
  } catch {
    return null;
  }
}

// Which newer realms are live. New realms wait for a package approver on
// Onyx, so the app keeps working on the older ones until then.
const live = { board1: false, board2: false, dir2: false, dir3: false, grants: false };
let detected = null;
function detect() {
  return (detected ||= (async () => {
    // Onyx sometimes drops a request, so try each check up to 3 times before
    // deciding a realm is not live.
    const ok = async (f) => { for (let i = 0; i < 3; i++) { try { await f(); return true; } catch { await sleep(600 * (i + 1)); } } return false; };
    // Gild starts fresh on mainnet, so the earlier realms are only checked on testnet.
    const old = (f) => (NET.legacy ? ok(f) : Promise.resolve(false));
    [live.board1, live.board2, live.dir2, live.dir3, live.grants] = await Promise.all([old(() => qjson("StatsJSON()", BOARD1)), ok(() => qjson("StatsJSON()", BOARD2)), old(() => qjson("BuildersJSON(0, 1)", PROFILES_V2)), ok(() => qjson("BuildersJSON(0, 1)", PROFILES_V3)), ok(() => qjson("StatsJSON()", GRANTS))]);
    PROFILES = live.dir3 || !NET.legacy ? PROFILES_V3 : live.dir2 ? PROFILES_V2 : PROFILES_V1;
  })());
}

// Tasks live on up to three boards: v0 (the first), v1 and v2. Each task is
// tagged with its board so links and actions go to the right realm. New tasks
// go to the newest live board.
const pkgOf = (b) => (b === "v2" ? BOARD2 : b === "v1" ? BOARD1 : REALM);
const tag = (b) => (t) => t && Object.assign(t, { b, minDone: t.minDone || 0, invite: t.invite || "", arbiter: t.arbiter || "" });
async function boards() { await detect(); return [(live.board2 || !NET.legacy) && "v2", live.board1 && "v1", NET.legacy && "v0"].filter(Boolean); }
const newest = () => (live.board2 || !NET.legacy ? "v2" : live.board1 ? "v1" : "v0");
async function eachBoard(fn) { return eachBoard2(await boards(), fn); }
async function eachBoard2(bs, fn) {
  const pages = await Promise.all(bs.map(async (b) => { const p = await fn(b); p.items.forEach(tag(b)); return p; }));
  return { total: pages.reduce((n, p) => n + p.total, 0), items: pages.flatMap((p) => p.items).sort((x, y) => y.createdAt - x.createdAt) };
}

const api = {
  stats: async () => {
    const all = await Promise.all((await boards()).map((b) => qjson("StatsJSON()", pkgOf(b))));
    return all.reduce((s, x) => ({ open: s.open + x.open, locked: s.locked + x.locked, paid: s.paid + x.paid, completed: s.completed + x.completed }), { open: 0, locked: 0, paid: 0, completed: 0 });
  },
  task: async (id, b = "v0") => tag(b)(await qjson(`TaskJSON(${int(id)})`, pkgOf(b))),
  tasks: (filter) => eachBoard((b) => qjson(`TasksJSON("${filter === "all" ? "all" : "open"}", 0, 50)`, pkgOf(b))),
  posted: (a) => eachBoard((b) => qjson(`PosterTasksJSON("${addr(a)}", 0, 50)`, pkgOf(b))),
  doing: (a) => eachBoard((b) => qjson(`DoerTasksJSON("${addr(a)}", 0, 50)`, pkgOf(b))),
  invites: async (a) => {
    const bs = (await boards()).filter((b) => b !== "v0");
    if (!bs.length) return { total: 0, items: [] };
    return eachBoard2(bs, (b) => qjson(`InvitesJSON("${addr(a)}", 0, 50)`, pkgOf(b)));
  },
  arbitrating: async (a) => {
    if (!(await boards()).includes("v2")) return { total: 0, items: [] };
    return eachBoard2(["v2"], (b) => qjson(`ArbiterTasksJSON("${addr(a)}", 0, 50)`, pkgOf(b)));
  },
  // completed and earned come from the newest board, which counts every board.
  // verified and disputes exist only on v2.
  profile: async (a) => {
    const ps = await Promise.all((await boards()).map((b) => qjson(`ProfileJSON("${addr(a)}")`, pkgOf(b))));
    return { verified: 0, disputesRaised: 0, disputesReceived: 0, ...ps[0], posted: ps.reduce((n, p) => n + p.posted, 0), spent: ps.reduce((n, p) => n + p.spent, 0) };
  },
  builders: (offset = 0) => (NET.legacy ? qjson(`BuildersJSON(${int(offset)}, 50)`, BUILDERS) : Promise.resolve({ total: 0, items: [] })),
};
function addr(a) {
  if (!ADDR_RE.test(a)) throw new Error("bad address");
  return a;
}
function int(n) {
  const v = Number(n);
  if (!Number.isSafeInteger(v) || v < 0) throw new Error("bad number");
  return v;
}

// ---------- wallet ----------

const wallet = { address: null, chainId: null, balance: null };

function adena() {
  return window.adena;
}

async function waitForAdena(ms = 1500) {
  const t0 = Date.now();
  while (!adena() && Date.now() - t0 < ms) await sleep(100);
  return adena();
}

async function readAccount() {
  const a = adena();
  if (!a) return false;
  const r = await a.GetAccount();
  if (r?.status !== "success" || !r.data?.address) return false;
  wallet.address = r.data.address;
  wallet.chainId = r.data.chainId || null;
  wallet.balance = await balanceOf(wallet.address);
  return true;
}

async function connect() {
  const a = await waitForAdena();
  if (!a) {
    toast(`Install the <a href="https://adena.app" target="_blank" rel="noopener">Adena wallet</a> to continue. It is free. Or <a href="#/practice">try a practice task</a> first.`, true, 9000);
    return false;
  }
  const r = await a.AddEstablish("Gild");
  if (r?.status !== "success" && r?.type !== "ALREADY_CONNECTED") {
    toast(walletError(r), true);
    return false;
  }
  await readAccount();
  if (wallet.chainId !== CHAIN_ID) await switchNetwork();
  paintWallet();
  route();
  return !!wallet.address;
}

async function switchNetwork() {
  const a = adena();
  if (!a) return false;
  let r = await a.SwitchNetwork(CHAIN_ID);
  if (r?.type === "UNADDED_NETWORK") {
    const add = await a.AddNetwork({ chainId: CHAIN_ID, chainName: CHAIN_NAME, rpcUrl: RPC });
    if (add?.status !== "success" && add?.type !== "NETWORK_ALREADY_EXISTS") {
      toast(walletError(add), true);
      return false;
    }
    r = await a.SwitchNetwork(CHAIN_ID);
  }
  if (r?.status === "success" || r?.type === "REDUNDANT_CHANGE_REQUEST") {
    wallet.chainId = CHAIN_ID;
    paintWallet();
    return true;
  }
  toast(walletError(r), true);
  return false;
}

function paintWallet() {
  const label = $("#wallet-label");
  if (wallet.address) {
    const bal = wallet.balance == null ? "" : ` · ${gnot(wallet.balance)} GNOT`;
    label.textContent = `${short(wallet.address)}${bal}`;
  } else {
    label.textContent = "Connect wallet";
  }
  const bar = $("#net");
  if (wallet.address && wallet.chainId && wallet.chainId !== CHAIN_ID) {
    bar.hidden = false;
    bar.innerHTML = `Your wallet is on ${esc(wallet.chainId)}. This Gild app runs on ${esc(NET.name)} (${esc(CHAIN_ID)}). <button class="btn sm ghost" id="switch">Switch network</button>`;
    $("#switch").onclick = switchNetwork;
  } else if (wallet.address && wallet.balance === 0) {
    bar.hidden = false;
    bar.innerHTML = FAUCET
      ? `Your wallet has no test GNOT yet. <a href="${FAUCET}" target="_blank" rel="noopener"><b>Get free GNOT from the faucet</b></a>`
      : `Your wallet has no GNOT on ${esc(NET.name)} yet. You need a little for network fees. <a href="?net=testnet#/"><b>Try Gild on the testnet</b></a> with free test GNOT.`;
  } else {
    bar.hidden = true;
  }
}

// Sends one MsgCall through Adena. Returns true when the chain accepted it.
// Some Adena versions never resolve DoContract even after the tx lands, so
// when a `seen` check is given we also watch the chain and stop waiting as
// soon as the change shows up there.
async function call(func, args, sendUgnot = 0, seen = null, pkg = REALM) {
  if (!wallet.address && !(await connect())) return false;
  if (wallet.chainId !== CHAIN_ID && !(await switchNetwork())) return false;
  const tx = adena().DoContract({
    messages: [{
      type: "/vm.m_call",
      value: {
        caller: wallet.address,
        send: sendUgnot > 0 ? `${sendUgnot}ugnot` : "",
        pkg_path: pkg,
        func,
        args: args.map(String),
      },
    }],
    memo: "",
  }).then((r) => ({ r }), (e) => ({ r: { message: e?.message } }));
  const watch = seen ? watchChain(seen) : new Promise(() => {});
  const out = await Promise.race([tx, watch]);
  if (out.seen) return true;
  const r = out.r;
  if (r?.status !== "success") {
    toast(walletError(r), true, 7000);
    return false;
  }
  return true;
}

// Polls `seen` for up to 3 minutes. Resolves only when it reports true.
async function watchChain(seen) {
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    try {
      if (await seen()) return { seen: true };
    } catch {}
  }
  return new Promise(() => {});
}

function walletError(r) {
  const type = r?.type || "";
  const msg = `${r?.message || ""} ${JSON.stringify(r?.data || "")}`;
  const gild = msg.match(/(?:gild|builders): ([^"\\\n]+)/);
  if (gild) return cap(gild[1].trim()) + ".";
  if (/REJECTED/.test(type)) return "You cancelled in Adena.";
  if (type === "WALLET_LOCKED") return "Unlock Adena and try again.";
  if (type === "NOT_CONNECTED") return "Connect your wallet first.";
  if (type === "UNRESOLVED_TRANSACTION_EXISTS") return "Finish the open Adena window first.";
  if (type === "NO_ACCOUNT") return "Create an account in Adena first.";
  if (/insufficient/i.test(msg)) return `Not enough GNOT for this and the network fee.${FAUCET ? ` <a href="${FAUCET}" target="_blank" rel="noopener">Get test GNOT</a>.` : ""}`;
  return r?.message ? esc(r.message) : "Something went wrong. Try again.";
}

// ---------- formatting ----------

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function firstLine(s) {
  const m = String(s || "").match(/gild: [^\n"]+/);
  return m ? m[0] : String(s || "").split("\n").find((l) => l.trim()) || "";
}
function short(a) { return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : ""; }
function gnot(u) {
  const v = Number(u) / UGNOT;
  return v.toLocaleString("en-US", { maximumFractionDigits: 6 });
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function now() { return Math.floor(Date.now() / 1000); }
function rel(ts) {
  if (!ts) return "";
  const d = ts - now();
  const a = Math.abs(d);
  const unit = a < 3600 ? [Math.max(1, Math.round(a / 60)), "min"] : a < 86400 ? [Math.round(a / 3600), "hour"] : [Math.round(a / 86400), "day"];
  const txt = `${unit[0]} ${unit[1]}${unit[0] === 1 ? "" : "s"}`;
  return d >= 0 ? `in ${txt}` : `${txt} ago`;
}
function date(ts) {
  return ts ? new Date(ts * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
}
function pill(status) { return `<span class="pill ${esc(status)}">${esc(STATUS[status] || status)}</span>`; }
function who(addr) {
  if (!addr) return "—";
  const me = addr === wallet.address ? " (you)" : "";
  return `<a class="mono" href="#/u/${esc(addr)}">${esc(short(addr))}</a>${me}`;
}
// The photo is the builder's GitHub avatar when their profile has a GitHub
// username (already validated on chain). The gradient sits underneath and
// stays visible if the image is missing or blocked.
function avatar(addr, github = "") {
  let h = 0;
  for (const c of addr) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = 30 + (h % 20), b = (h >> 8) % 360;
  const svg = (cls) => `<svg${cls} viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="av${h}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${a + 12} 70% 82%)"/><stop offset="1" stop-color="hsl(${b} 22% 30%)"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#av${h})"/></svg>`;
  if (!github || !GH_RE.test(github)) return svg(' class="avatar"');
  return `<span class="avatar avwrap">${svg("")}<img class="avph" src="https://github.com/${esc(github)}.png?size=176" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`;
}
addEventListener("error", (e) => { if (e.target?.classList?.contains("avph")) e.target.remove(); }, true);

let toastTimer;
function toast(html, bad = false, ms = 4500) {
  const t = $("#toast");
  t.innerHTML = html;
  t.className = `toast${bad ? " bad" : ""}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

function busy(btn, on, label) {
  if (!btn) return;
  if (on) {
    btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin"></span>${label || "Confirm in Adena"}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
  }
}

function failBox(e) {
  return `<div class="empty"><h2>Could not reach the chain</h2><p>${esc(e.message || e)}</p><button class="btn ghost" onclick="location.reload()">Try again</button></div>`;
}

// ---------- views ----------

function taskHref(t) { return t.b === "v2" ? `#/t2/${t.id}` : t.b === "v1" ? `#/t/${t.id}` : `#/task/${t.id}`; }
// On v2 a gate counts distinct verified posters; on v1 it counts paid tasks.
const gateUnit = (t, n) => (t.b === "v2" ? `verified poster${n > 1 ? "s" : ""}` : `paid task${n > 1 ? "s" : ""}`);
const gateHave = (t, rec) => (t.b === "v2" ? rec?.verified ?? 0 : rec?.completed ?? 0);
function gateText(t) {
  if (t.invite) return t.invite === wallet.address ? "Offered to you" : "Direct offer";
  return t.minDone ? `${t.minDone}+ ${gateUnit(t, t.minDone)}` : "";
}
function gate(t) { const g = gateText(t); return g ? `<span class="gate">${esc(g)}</span>` : ""; }

function card(t) {
  const due = t.status === "open" || t.status === "taken"
    ? (t.deadline > now() ? `Due ${rel(t.deadline)}` : "Deadline passed")
    : t.status === "in_review" ? "Work sent" : date(t.closedAt);
  return `<a class="card" href="${taskHref(t)}">
    <div>
      <h3>${esc(t.title)}</h3>
      <div class="meta" style="margin-top:10px">${pill(t.status)}${gate(t)}<span class="cat">${esc(t.category)}</span><span>${esc(due)}</span></div>
    </div>
    <div class="amt">${gnot(t.reward)}<small>GNOT</small></div>
  </a>`;
}

async function boardView() {
  let filter = sessionStorage.getItem("gild.filter") || "open";
  view.innerHTML = `
    <div class="head">
      <div><h1>Find work</h1><p class="sub">Every reward below is already locked in the contract.</p></div>
      <div class="pact"><a class="btn ghost" href="#/practice">Try it without a wallet</a><a class="btn" href="#/post">Post a task</a></div>
    </div>
    <div class="stats" id="stats">${[0, 1, 2, 3].map(() => `<div class="stat"><b>&nbsp;</b><span>&nbsp;</span></div>`).join("")}</div>
    <div class="dirbar">
      <div class="tabs" role="tablist">
        <button data-f="open" role="tab">Open</button>
        <button data-f="all" role="tab">All tasks</button>
      </div>
      <label class="search">${ICON.search}<input id="tq" type="search" placeholder="Search tasks" autocomplete="off" aria-label="Search tasks"></label>
      <select class="select" id="tsort" aria-label="Sort"><option value="new">Newest</option><option value="reward">Highest reward</option><option value="due">Due soonest</option></select>
    </div>
    <div class="chips" id="tcats" style="margin-bottom:20px">${["all", ...CATEGORIES].map((c) => `<button type="button" class="chip sm" data-c="${c}">${c === "all" ? "All" : c}</button>`).join("")}</div>
    <div class="list" id="list"></div>
    <div class="more"><button class="btn ghost hidden" id="more">Show more</button></div>`;

  api.stats().then((s) => {
    $("#stats").innerHTML = `
      <div class="stat"><b>${s.open}</b><span>Open tasks</span></div>
      <div class="stat"><b>${gnot(s.locked)}</b><span>GNOT locked</span></div>
      <div class="stat"><b>${gnot(s.paid)}</b><span>GNOT paid out</span></div>
      <div class="stat"><b>${s.completed}</b><span>Tasks completed</span></div>`;
  }).catch(() => {});

  let all = [], items = [], shown = 0;
  let cat = sessionStorage.getItem("gild.cat") || "all";
  const list = $("#list"), more = $("#more");
  // Search, category and sort run on the tasks already loaded from the chain.
  const refine = () => {
    const q = $("#tq").value.trim().toLowerCase();
    const sort = $("#tsort").value;
    items = all.filter((t) => (cat === "all" || t.category === cat) && (!q || `${t.title} ${t.details} ${t.done} ${t.category}`.toLowerCase().includes(q)));
    items.sort((x, y) => sort === "reward" ? y.reward - x.reward : sort === "due" ? x.deadline - y.deadline : y.createdAt - x.createdAt);
    $("#tcats").querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.dataset.c === cat));
  };
  async function load(reset, fetch = true) {
    if (reset) {
      if (fetch) {
        list.innerHTML = `<div class="skel"></div><div class="skel"></div><div class="skel"></div>`;
        try { all = (await api.tasks(filter)).items; } catch (e) { list.innerHTML = failBox(e); return; }
      }
      refine();
      list.innerHTML = "";
      shown = 0;
      if (!items.length) {
        list.innerHTML = all.length
          ? `<div class="empty"><h2>No tasks match</h2><p>Try another search or category.</p></div>`
          : `<div class="empty"><h2>${filter === "open" ? "No open tasks right now" : "No tasks yet"}</h2><p>Post the first one. The reward is locked until the work is done.</p><a class="btn" href="#/post">Post a task</a></div>`;
        more.classList.add("hidden");
        return;
      }
    }
    const next = items.slice(shown, shown + PAGE);
    list.insertAdjacentHTML("beforeend", next.map(card).join(""));
    shown += next.length;
    more.classList.toggle("hidden", shown >= items.length);
  }
  view.querySelectorAll(".tabs button").forEach((b) => {
    b.classList.toggle("on", b.dataset.f === filter);
    b.onclick = () => {
      filter = b.dataset.f;
      sessionStorage.setItem("gild.filter", filter);
      view.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
      load(true);
    };
  });
  $("#tcats").onclick = (e) => {
    const c = e.target.closest("[data-c]");
    if (!c) return;
    cat = c.dataset.c;
    sessionStorage.setItem("gild.cat", cat);
    load(true, false);
  };
  $("#tq").oninput = () => load(true, false);
  $("#tsort").onchange = () => load(true, false);
  more.onclick = () => load(false);
  load(true);
}

async function taskView(id, board = "v0") {
  view.innerHTML = `<a class="back" href="#/">← All tasks</a><div class="skel" style="height:320px"></div>`;
  let t;
  try {
    t = await api.task(id, board);
  } catch (e) {
    view.innerHTML = failBox(e);
    return;
  }
  if (!t) {
    view.innerHTML = `<a class="back" href="#/">← All tasks</a><div class="empty"><h2>Task not found</h2><p>There is no task #${esc(id)}.</p><a class="btn" href="#/">Back to the board</a></div>`;
    return;
  }
  const me = wallet.address;
  const isPoster = me && me === t.poster;
  const isDoer = me && me === t.doer;
  const isArbiter = me && t.arbiter && me === t.arbiter;
  const past = t.deadline <= now();

  const steps = [
    ["Posted and locked", t.createdAt],
    ["Taken", t.takenAt],
    ["Work sent", t.submittedAt],
    ...(t.disputedAt ? [["Disputed", t.disputedAt]] : []),
    [t.status === "refunded" ? "Refunded" : t.status === "split" ? "Split" : "Paid", t.closedAt],
  ];
  const timeline = steps.map(([l, ts]) => `<li class="${ts ? "" : "off"}"><i></i><div>${l}${ts ? ` <span class="quiet">· ${esc(date(ts))}</span>` : ""}</div></li>`).join("");

  view.innerHTML = `
    <a class="back" href="#/">← All tasks</a>
    <div class="task">
      <article>
        <div class="meta" style="margin-bottom:14px">${pill(t.status)}<span class="cat">${esc(t.category)}</span><span>Task #${t.id}</span></div>
        <h1>${esc(t.title)}</h1>
        ${t.details ? `<div class="block"><h4>Details</h4><p class="prose">${esc(t.details)}</p></div>` : ""}
        ${t.done ? `<div class="block"><h4>Done means</h4><p class="prose">${esc(t.done)}</p></div>` : ""}
        ${t.workUrl ? `<div class="block"><h4>Work</h4><p class="prose"><a href="${esc(t.workUrl)}" target="_blank" rel="noopener nofollow ugc">${esc(t.workUrl)}</a></p></div>` : ""}
        ${t.changesNote ? `<div class="block"><h4>Changes asked</h4><p class="prose">${esc(t.changesNote)}</p></div>` : ""}
        ${t.disputeReason ? `<div class="block"><h4>Dispute</h4><p class="prose">${esc(t.disputeReason)}</p></div>` : ""}
        <div class="block"><h4>Progress</h4><ul class="timeline">${timeline}</ul></div>
      </article>
      <aside class="panel">
        <div class="big">${gnot(t.reward)}<small>GNOT</small></div>
        <ul class="rows">
          <li><span>Status</span><span>${pill(t.status)}</span></li>
          <li><span>Poster</span><span>${who(t.poster)}</span></li>
          <li><span>Doer</span><span>${who(t.doer)}</span></li>
          <li><span>Who can take it</span><span>${t.invite ? `Only ${who(t.invite)}` : t.minDone ? `${t.minDone}+ ${gateUnit(t, t.minDone)}` : "Anyone"}</span></li>
          ${t.b === "v2" ? `<li><span>Arbiter</span><span>${t.arbiter ? who(t.arbiter) : "None · 50/50 on dispute"}</span></li>` : ""}
          ${t.settleableAt ? `<li><span>Arbiter decides by</span><span>${esc(date(t.settleableAt))}</span></li>` : ""}
          <li><span>Deadline</span><span title="${esc(date(t.deadline))}">${esc(date(t.deadline))}</span></li>
          ${t.claimableAt ? `<li><span>Doer can claim from</span><span>${esc(date(t.claimableAt))}</span></li>` : ""}
        </ul>
        <div class="act" id="act"></div>
      </aside>
    </div>`;

  // A gated task needs the viewer's record before we can say whether they qualify.
  const myRec = me && t.minDone > 0 && t.status === "open" && !isPoster ? await api.profile(me).catch(() => null) : null;
  const act = $("#act");
  const btn = (fn, label, cls = "") => `<button class="btn ${cls}" data-fn="${fn}">${label}</button>`;
  let html = "";

  if (!me && (t.status === "open" || t.status === "taken" || t.status === "in_review" || t.status === "disputed")) {
    html = `${btn("connect", "Connect wallet")}<p class="note">Connect Adena to take this task or act on it.</p>`;
  } else if (t.status === "open") {
    if (isPoster) {
      html = `<p class="callout">Waiting for a doer. You can cancel any time before someone takes it.</p>${btn("Cancel", "Cancel and refund", "danger")}`;
    } else if (past) {
      html = `<p class="callout">The deadline has passed. This task can no longer be taken.</p>`;
    } else if (t.invite && t.invite !== me) {
      html = `<p class="callout">This task was offered directly to ${who(t.invite)}. Only they can take it.</p>`;
    } else if (isArbiter) {
      html = `<p class="callout">You are the arbiter of this task, so you cannot take it. If the poster disputes the work, you decide the split.</p>`;
    } else if (t.minDone > 0 && gateHave(t, myRec) < t.minDone) {
      const n = gateHave(t, myRec);
      html = `<p class="callout warn">This task is for builders with ${t.minDone} ${gateUnit(t, t.minDone)} on Gild. You have ${n}. The contract checks this, so it cannot be skipped.</p><a class="btn ghost" href="#/">Find open tasks</a>`;
    } else {
      const n = gateHave(t, myRec);
      const why = t.invite ? `<p class="callout ok">The poster offered this task to you directly.</p>` : t.minDone ? `<p class="callout ok">Your record qualifies: ${n} ${gateUnit(t, n)}.</p>` : "";
      html = `${why}${btn("Take", "Take this task", "gold")}<p class="note">Only you can work on it once you take it. Send your work before ${esc(date(t.deadline))}.</p>`;
    }
  } else if (t.status === "taken") {
    if (isDoer) {
      html = `
        ${t.changesAsked ? `<p class="callout warn">The poster asked for changes. See the note on the left.</p>` : ""}
        ${past ? `<p class="callout warn">The deadline has passed. Send your work now. The poster may cancel at any time.</p>` : ""}
        <div class="field"><label for="url">Link to your work</label><input class="input" id="url" type="url" placeholder="https://github.com/…" maxlength="300"><span class="err" id="urlerr"></span></div>
        ${btn("Submit", "Send work")}
        ${btn("Release", "Give the task back", "ghost")}`;
    } else if (isPoster) {
      html = past
        ? `<p class="callout warn">The doer missed the deadline without sending work. You can cancel and get your reward back.</p>${btn("Cancel", "Cancel and refund", "danger")}`
        : `<p class="callout">Someone is working on it. You can cancel only if no work arrives by the deadline.</p>`;
    } else {
      html = `<p class="callout">Someone is already working on this task.</p>`;
    }
  } else if (t.status === "in_review") {
    if (isPoster) {
      html = `
        <p class="callout">Check the work. If you stay silent, the doer can claim the reward from ${esc(date(t.claimableAt))}.</p>
        ${btn("Approve", "Approve and pay", "gold")}
        ${t.changesAsked ? `<p class="note">You already asked for changes once.</p>` : `
        <div class="field" style="margin-top:8px"><label for="note">Ask for changes (once)</label><textarea class="textarea" id="note" maxlength="1000" placeholder="What needs to change?" style="min-height:90px"></textarea><span class="err" id="noteerr"></span></div>
        ${btn("RequestChanges", "Ask for changes", "ghost")}`}
        ${disputeBox(t)}`;
    } else if (isDoer) {
      html = now() >= t.claimableAt
        ? `<p class="callout ok">The poster did not answer in 7 days. Claim the reward now: until your claim lands, the poster can still use their one request for changes.</p>${btn("ClaimAfterSilence", "Claim reward", "gold")}`
        : `<p class="callout">Your work is in review. If the poster does not answer, you can claim the reward ${esc(rel(t.claimableAt))}.</p>`;
    } else {
      html = `<p class="callout">Work was sent and is in review.</p>`;
    }
  } else if (t.status === "disputed") {
    const stale = now() >= t.settleableAt;
    if (isArbiter) {
      html = `
        <p class="callout warn">The poster disputed the work. Read the task, the work and the reason, then choose the doer's share.</p>
        <div class="field"><label for="share">Doer's share: <b id="sharev">50</b>%</label><input id="share" type="range" min="0" max="100" step="5" value="50" style="width:100%"><span class="hint">100% pays the doer in full and counts on their record. 0% refunds the poster.</span></div>
        ${btn("Resolve", "Decide and pay out", "gold")}
        <p class="note">If you have not decided by ${esc(date(t.settleableAt))}, either side can split it 50/50.</p>`;
    } else if (isPoster || isDoer) {
      html = stale
        ? `<p class="callout warn">The arbiter did not decide within 14 days. Either side can now split the reward 50/50.</p>${btn("SettleStale", "Split 50/50", "ghost")}`
        : `<p class="callout">Disputed. ${who(t.arbiter)} decides the split. If they have not decided by ${esc(date(t.settleableAt))}, either side can split it 50/50.</p>`;
    } else {
      html = `<p class="callout">The work is disputed and waiting for the arbiter.</p>`;
    }
  } else if (t.status === "split") {
    html = `<p class="callout">Dispute settled: ${t.doerShare}% to ${who(t.doer)}, ${100 - t.doerShare}% back to ${who(t.poster)} (${esc(closedText(t.paidBy))}).</p>`;
  } else if (t.status === "paid") {
    html = `<p class="callout ok">Paid to ${who(t.doer)} by ${esc(closedText(t.paidBy))}.</p>`;
  } else if (t.status === "refunded") {
    html = t.paidBy === "arbiter"
      ? `<p class="callout">The arbiter refunded the full reward to the poster.</p>`
      : `<p class="callout">Cancelled. The reward went back to the poster.</p>`;
  }
  act.innerHTML = html;
  const share = $("#share");
  if (share) share.oninput = () => ($("#sharev").textContent = share.value);

  act.querySelectorAll("button[data-fn]").forEach((b) => {
    b.onclick = async () => {
      const fn = b.dataset.fn;
      if (fn === "connect") return connect();
      let args = [t.id];
      if (fn === "Submit") {
        const url = $("#url").value.trim();
        if (!/^https:\/\/[^\s"<>`]+$/.test(url) || url.length > 300) {
          $("#urlerr").textContent = "Use a link that starts with https:// and has no spaces.";
          return;
        }
        args.push(url);
      }
      if (fn === "RequestChanges") {
        const note = $("#note").value.trim();
        if (!note) {
          $("#noteerr").textContent = "Write what needs to change.";
          return;
        }
        args.push(note);
      }
      if (fn === "Dispute") {
        const reason = $("#reason").value.trim();
        if (!reason) {
          $("#reasonerr").textContent = "Say what is wrong with the work.";
          return;
        }
        const msg = t.arbiter
          ? "Dispute this work? The arbiter will decide how the reward is split. The dispute shows on both profiles."
          : "Dispute this work? With no arbiter, the reward is split 50/50 right away. The dispute shows on both profiles.";
        if (!confirm(msg)) return;
        args.push(reason);
      }
      if (fn === "Resolve") {
        const v = Number($("#share").value);
        if (!confirm(`Give the doer ${v}% and the poster ${100 - v}%? This cannot be undone.`)) return;
        args.push(v);
      }
      if (fn === "SettleStale" && !confirm("Split the reward 50/50?")) return;
      if (fn === "Cancel" && !confirm("Cancel this task and get the reward back?")) return;
      if (fn === "Release" && !confirm("Give this task back? Someone else can then take it.")) return;
      const changed = (n) => n && (n.status !== t.status || n.changesAsked !== t.changesAsked || n.workUrl !== t.workUrl);
      busy(b, true);
      const ok = await call(fn, args, 0, async () => changed(await api.task(t.id, t.b)), pkgOf(t.b));
      busy(b, false);
      if (!ok) return;
      toast(doneText(fn));
      await refreshAfter(() => api.task(t.id, t.b), changed);
      wallet.balance = await balanceOf(wallet.address);
      paintWallet();
      taskView(t.id, t.b);
    };
  });
}

// disputeBox is the poster's dispute form on a v2 task in review.
function disputeBox(t) {
  if (t.b !== "v2") return "";
  if (!t.arbiter && !t.changesAsked) return `<p class="note" style="margin-top:12px">Not what you asked for? With no arbiter, ask for changes first. If the next version is still wrong, you can dispute it for a 50/50 split.</p>`;
  const what = t.arbiter ? `${who(t.arbiter)} will decide how to split the reward.` : "With no arbiter, the reward is split 50/50 right away.";
  return `
    <div class="field" style="margin-top:14px"><label for="reason">Dispute the work</label><textarea class="textarea" id="reason" maxlength="1000" placeholder="What is wrong with it?" style="min-height:80px"></textarea><span class="hint">${what} It shows on both profiles.</span><span class="err" id="reasonerr"></span></div>
    <button class="btn danger" data-fn="Dispute">Dispute</button>`;
}

function closedText(by) {
  return {
    approval: "approval",
    silence: "the doer's claim after 7 days of silence",
    arbiter: "the arbiter's decision",
    no_arbiter: "a dispute with no arbiter",
    arbiter_timeout: "a 50/50 split after the arbiter's 14 days",
  }[by] || by || "approval";
}

function doneText(fn) {
  return {
    Take: "You took the task. Do the work and send the link.",
    Release: "You gave the task back.",
    Submit: "Work sent. The poster has 7 days to answer.",
    Approve: "Approved. The reward was paid.",
    RequestChanges: "Changes asked. The doer can send new work.",
    ClaimAfterSilence: "Reward claimed.",
    Dispute: "Disputed.",
    Resolve: "Decided. The reward was paid out.",
    SettleStale: "Split 50/50.",
    Cancel: "Cancelled. The reward is back in your wallet.",
  }[fn] || "Done.";
}

// Polls a read until the change shows up, so the page never shows stale state.
async function refreshAfter(read, changed, tries = 10) {
  for (let i = 0; i < tries; i++) {
    try {
      if (changed(await read())) return;
    } catch {}
    await sleep(1500);
  }
}

function postView(params = new URLSearchParams()) {
  const draft = JSON.parse(sessionStorage.getItem("gild.draft") || "{}");
  const to = ADDR_RE.test(params.get("to") || "") ? params.get("to") : "";
  if (to) { draft.who = "one"; draft.invite = to; }
  view.innerHTML = `
    <a class="back" href="#/">← Board</a>
    <div class="head"><div><h1>Post a task</h1><p class="sub">The reward is locked now and paid when you approve the work.</p></div></div>
    <div class="postgrid">
    <form class="form" id="f" novalidate>
      <div class="field"><label for="title">Title</label><input class="input" id="title" maxlength="120" placeholder="Fix the login button on mobile" value="${esc(draft.title)}"><div class="count"><span id="tc">0</span>/120</div></div>
      <div class="field"><label>Category</label><div class="chips" id="cats">${CATEGORIES.map((c) => `<button type="button" class="chip${(draft.category || "code") === c ? " on" : ""}" data-c="${c}">${c}</button>`).join("")}</div></div>
      <div class="field"><label for="details">Details</label><textarea class="textarea" id="details" maxlength="4000" placeholder="What needs to be done? Add links if useful.">${esc(draft.details)}</textarea></div>
      <div class="field"><label for="done">Done means</label><textarea class="textarea" id="done" maxlength="1000" style="min-height:90px" placeholder="A pull request that fixes the bug and passes the tests.">${esc(draft.done)}</textarea><span class="hint">Clear tasks get taken faster.</span></div>
      <div class="row2">
        <div class="field"><label for="reward">Reward (GNOT)</label><input class="input" id="reward" type="number" min="${MIN_REWARD}" step="1" inputmode="decimal" value="${esc(draft.reward || 10)}"><span class="hint">At least ${MIN_REWARD} GNOT.</span></div>
        <div class="field"><label for="days">Deadline</label><select class="select" id="days">${[1, 3, 7, 14, 30, 60].map((d) => `<option value="${d}"${(draft.days || 7) == d ? " selected" : ""}>${d} day${d > 1 ? "s" : ""} from now</option>`).join("")}</select><span class="hint">Nobody can take it after this.</span></div>
      </div>
      <div class="field" id="whof" hidden>
        <label>Who can take it</label>
        <div class="chips" id="who">
          <button type="button" class="chip" data-w="any">Anyone</button>
          <button type="button" class="chip" data-w="exp">Proven builders</button>
          <button type="button" class="chip" data-w="one">One person</button>
        </div>
        <div id="who-exp" hidden><select class="select" id="mindone" aria-label="Paid tasks needed">${[1, 2, 3, 5, 10].map((n) => `<option value="${n}"${(draft.minDone || 1) == n ? " selected" : ""}>At least ${n} paid Gild task${n > 1 ? "s" : ""}</option>`).join("")}</select></div>
        <div id="who-one" hidden><input class="input mono" id="invite" maxlength="40" placeholder="g1… address" autocomplete="off" value="${esc(draft.invite || "")}"><div id="who-pv" style="margin-top:10px"></div></div>
        <span class="hint" id="who-hint"></span>
        <span class="err" id="inverr"></span>
      </div>
      <div class="field" id="arbf" hidden>
        <label for="arbiter">Arbiter (optional)</label>
        <input class="input mono" id="arbiter" maxlength="40" placeholder="g1… address of someone both sides trust" autocomplete="off" value="${esc(draft.arbiter || "")}">
        <span class="hint">If you dispute the work, the arbiter decides the split. Leave it empty and a dispute splits 50/50 after one round of changes.</span>
        <span class="err" id="arberr"></span>
      </div>
      <div class="summary"><div><b id="sum">—</b><div class="note">Locked now. Refund if nobody takes it.</div></div><button class="btn gold" id="go" type="submit">Lock reward and post</button></div>
      <span class="err" id="ferr"></span>
    </form>
    <aside class="side">
      <p class="eyebrow">Preview</p>
      <div class="card preview" aria-live="polite">
        <div>
          <h3 id="pv-title">Your task title</h3>
          <div class="meta" style="margin-top:10px"><span class="pill open">Open</span><span id="pv-gate"></span><span class="cat" id="pv-cat">code</span><span id="pv-due">Due in 7 days</span></div>
        </div>
        <div class="amt" id="pv-amt">10<small>GNOT</small></div>
      </div>
      <div class="sidebox">
        <p class="eyebrow">What happens next</p>
        <ol class="steps">
          <li><b>Reward locked.</b> It moves into the contract, not to Gild.</li>
          <li><b>One doer takes it.</b> Nobody else can work on it then.</li>
          <li><b>Work arrives.</b> Approve it, ask for changes once, or dispute it.</li>
          <li><b>Paid.</b> On approval, or the doer claims it after 7 days of silence.</li>
        </ol>
      </div>
      <div class="sidebox soft">
        <p class="eyebrow">Your money is safe</p>
        <ul class="ticks">
          <li>Cancel any time before someone takes it</li>
          <li>Refund if no work arrives by the deadline</li>
          <li>Dispute bad work: your arbiter decides, or it splits 50/50</li>
          <li>No Gild fee. Only a small network fee</li>
        </ul>
      </div>
    </aside>
    </div>`;

  let category = draft.category || "code";
  let whoMode = draft.who || "any";
  const f = $("#f");
  const val = () => ({
    who: whoMode,
    minDone: Number($("#mindone").value),
    invite: $("#invite").value.trim(),
    arbiter: $("#arbiter").value.trim(),
    title: $("#title").value.trim(),
    details: $("#details").value.trim(),
    done: $("#done").value.trim(),
    category,
    reward: $("#reward").value,
    days: Number($("#days").value),
  });
  const sync = () => {
    const v = val();
    $("#tc").textContent = v.title.length;
    const r = Number(v.reward);
    $("#sum").textContent = r > 0 ? `${gnot(Math.round(r * UGNOT))} GNOT, due ${date(now() + v.days * 86400)}` : "—";
    $("#pv-title").textContent = v.title || "Your task title";
    $("#pv-cat").textContent = v.category;
    $("#pv-due").textContent = `Due in ${v.days} day${v.days > 1 ? "s" : ""}`;
    $("#pv-amt").innerHTML = `${r > 0 ? gnot(Math.round(r * UGNOT)) : "0"}<small>GNOT</small>`;
    $("#pv-gate").innerHTML = live.board1 || live.board2 ? gate({ b: newest(), minDone: v.who === "exp" ? v.minDone : 0, invite: v.who === "one" ? v.invite || "x" : "" }) : "";
    $("#who").querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.dataset.w === v.who));
    $("#who-exp").hidden = v.who !== "exp";
    $("#who-one").hidden = v.who !== "one";
    $("#who-hint").textContent = {
      any: "Anyone with a wallet can take it.",
      exp: live.board2
        ? `Only people paid by at least ${v.minDone} different poster${v.minDone > 1 ? "s" : ""} on Gild (5 GNOT or more each). The contract checks their record.`
        : `Only people who already finished ${v.minDone} paid task${v.minDone > 1 ? "s" : ""} on Gild. The contract checks their record.`,
      one: "Only this address can take it. They see it under Offers on their profile.",
    }[v.who];
    sessionStorage.setItem("gild.draft", JSON.stringify(v));
  };
  f.addEventListener("input", sync);
  $("#who").onclick = (e) => {
    const c = e.target.closest("[data-w]");
    if (!c) return;
    whoMode = c.dataset.w;
    sync();
    if (whoMode === "one") $("#invite").focus();
  };
  let pvFor = "";
  const invitePreview = async () => {
    const a = $("#invite").value.trim();
    if (a === pvFor) return;
    pvFor = a;
    const box = $("#who-pv");
    if (!ADDR_RE.test(a)) { box.innerHTML = ""; return; }
    const p = await people.one(a).catch(() => null);
    if (pvFor !== a) return;
    box.innerHTML = p ? builderCard({ ...p, name: p.name || short(a) }, { static: true }) : `<p class="note">No builder profile for this address yet. You can still offer it the task.</p>`;
  };
  $("#invite").addEventListener("input", invitePreview);
  detect().then(() => {
    $("#whof").hidden = !(live.board1 || live.board2);
    $("#arbf").hidden = !live.board2;
    if (live.board2) $("#mindone").querySelectorAll("option").forEach((o) => (o.textContent = `Paid by at least ${o.value} different poster${o.value > 1 ? "s" : ""}`));
    sync();
    invitePreview();
  });
  $("#cats").onclick = (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    category = c.dataset.c;
    $("#cats").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c));
    sync();
  };
  sync();

  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = val();
    const err = $("#ferr");
    err.textContent = "";
    const ugnot = Math.round(Number(v.reward) * UGNOT);
    if (v.title.length < 3) return (err.textContent = "The title needs at least 3 characters.");
    if (!Number.isSafeInteger(ugnot) || ugnot < MIN_REWARD * UGNOT) return (err.textContent = `The reward must be at least ${MIN_REWARD} GNOT.`);
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v.title + v.details + v.done)) return (err.textContent = "Remove hidden control characters from the text.");
    const board = newest();
    const v1 = board !== "v0";
    const minDone = v1 && v.who === "exp" ? v.minDone : 0;
    const invite = v1 && v.who === "one" ? v.invite : "";
    const arbiter = board === "v2" ? v.arbiter : "";
    if (v1 && v.who === "one" && !ADDR_RE.test(invite)) { $("#inverr").textContent = "Enter a Gno.land address that starts with g1."; $("#invite").focus(); return; }
    $("#inverr").textContent = "";
    if (arbiter && !ADDR_RE.test(arbiter)) { $("#arberr").textContent = "Enter a Gno.land address that starts with g1, or leave it empty."; $("#arbiter").focus(); return; }
    if (arbiter && arbiter === invite) { $("#arberr").textContent = "The arbiter cannot be the person you offer the task to."; return; }
    $("#arberr").textContent = "";
    if (!wallet.address && !(await connect())) return;
    if (invite && invite === wallet.address) { $("#inverr").textContent = "You cannot offer a task to yourself."; return; }
    if (arbiter && arbiter === wallet.address) { $("#arberr").textContent = "You cannot be the arbiter of your own task."; return; }
    if (wallet.balance != null && wallet.balance < ugnot + UGNOT) {
      err.innerHTML = `You need ${gnot(ugnot)} GNOT plus a little for the network fee.${FAUCET ? ` <a href="${FAUCET}" target="_blank" rel="noopener">Get test GNOT</a>.` : ""}`;
      return;
    }
    const deadline = now() + v.days * 86400;
    const go = $("#go");
    busy(go, true);
    const before = await api.posted(wallet.address).catch(() => ({ total: 0, items: [] }));
    const args = board === "v2" ? [v.title, v.details, v.done, v.category, deadline, minDone, invite, arbiter]
      : v1 ? [v.title, v.details, v.done, v.category, deadline, minDone, invite]
      : [v.title, v.details, v.done, v.category, deadline];
    const ok = await call("Post", args, ugnot, async () => (await api.posted(wallet.address)).total > before.total, pkgOf(board));
    busy(go, false);
    if (!ok) return;
    sessionStorage.removeItem("gild.draft");
    toast("Posted. The reward is locked.");
    let made = null;
    await refreshAfter(() => api.posted(wallet.address), (p) => {
      if (p.total > before.total && p.items[0]) made = p.items[0];
      return made != null;
    });
    wallet.balance = await balanceOf(wallet.address);
    paintWallet();
    location.hash = made ? taskHref(made) : "#/";
  };
}

// ---------- builder profiles ----------
//
// Profiles live in builders/v1. Until that realm is enabled on the network,
// or for people who joined the older v0 list and have not saved a profile
// yet, we fall back to the v0 entry (pitch + link) so nobody disappears.

const LINK_RE = /^https:\/\/[^\s"<>`()[\]|]+$/;
const GH_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const X_RE = /^[A-Za-z0-9_]{1,15}$/;
const SKILL_RE = /^[a-z0-9 +#.-]{1,24}$/;
const LIMITS = { name: 40, headline: 160, bio: 600, skills: 6 };
const SUGGEST = ["gno", "go", "rust", "typescript", "react", "solidity", "docs", "design", "testing", "translation"];

let v1State = null; // null = unknown, true = live, false = not enabled yet
async function v1Live() {
  await detect();
  if (v1State !== null) return v1State;
  try { await qjson("BuildersJSON(0, 1)", PROFILES); v1State = true; } catch { v1State = false; }
  return v1State;
}

function fromV0(b) {
  return {
    address: b.address, name: "", headline: b.pitch, bio: "", skills: [], website: b.link,
    github: "", x: "", open: false, completed: b.completed, earned: b.earned,
    joinedAt: b.joinedAt, updatedAt: b.joinedAt, legacy: true,
  };
}

// Profiles saved in builders/v1 still show after builders/v2 goes live.
// They are marked `old` so their owner is asked to save once to move them.
// The newest directory comes first; profiles found only in older ones are
// marked `old` so their owner is asked to save once to move them.
async function dirs() { await detect(); return [(live.dir3 || !NET.legacy) && PROFILES_V3, live.dir2 && PROFILES_V2, NET.legacy && PROFILES_V1].filter(Boolean); }

const people = {
  async list() {
    const ds = await dirs();
    const [lists, v0] = await Promise.all([
      Promise.all(ds.map((d, i) => qjson("BuildersJSON(0, 50)", d).then((r) => r.items.map((p) => ({ ...p, old: i > 0 })), () => []))),
      api.builders(0).catch(() => ({ items: [] })),
    ]);
    const have = new Set();
    const out = [];
    for (const p of [...lists.flat(), ...v0.items.map(fromV0)]) if (!have.has(p.address)) { have.add(p.address); out.push(p); }
    return out;
  },
  async one(a) {
    const ds = await dirs();
    for (let i = 0; i < ds.length; i++) {
      const p = await qjson(`ProfileJSON("${addr(a)}")`, ds[i]).catch(() => null);
      if (p) return { ...p, old: i > 0 };
    }
    const v0 = await api.builders(0).catch(() => ({ items: [] }));
    const old = v0.items.find((b) => b.address === a);
    return old ? fromV0(old) : null;
  },
};

const ICON = {
  web: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18"/></svg>`,
  code: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/></svg>`,
  at: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.4a2.4 2.4 0 0 0 4.8 0V12a8.4 8.4 0 1 0-3.3 6.7"/></svg>`,
  share: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>`,
  edit: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>`,
  copy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`,
  badge: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5"/></svg>`,
  search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`,
};

function displayName(p) { return p.name || short(p.address); }
function openBadge(p) { return p.open ? `<span class="openb">Open to work</span>` : ""; }
function skillTags(skills, max = 6) {
  return skills?.length ? `<div class="tags">${skills.slice(0, max).map((s) => `<span class="tag">${esc(s)}</span>`).join("")}</div>` : "";
}
function linkRow(p) {
  const out = [];
  if (p.website) out.push(`<a class="lnk" href="${esc(p.website)}" target="_blank" rel="noopener nofollow ugc">${ICON.web}${esc(p.website.replace(/^https:\/\//, "").replace(/\/$/, ""))}</a>`);
  if (p.github) out.push(`<a class="lnk" href="https://github.com/${esc(p.github)}" target="_blank" rel="noopener nofollow">${ICON.code}${esc(p.github)}</a>`);
  if (p.x) out.push(`<a class="lnk" href="https://x.com/${esc(p.x)}" target="_blank" rel="noopener nofollow">${ICON.at}${esc(p.x)}</a>`);
  return out.length ? `<div class="lnks">${out.join("")}</div>` : "";
}

function builderCard(p, opts = {}) {
  const tag = opts.static ? "div" : "a";
  const href = opts.static ? "" : ` href="#/u/${esc(p.address)}"`;
  return `<${tag} class="bcard"${href}>
    ${avatar(p.address, p.github)}
    <div class="bmain">
      <div class="bname"><b>${esc(displayName(p))}</b>${p.address === wallet.address ? '<span class="quiet">you</span>' : ""}${openBadge(p)}</div>
      <p>${esc(p.headline) || '<span class="quiet">Your headline shows here.</span>'}</p>
      ${skillTags(p.skills)}
    </div>
    <div class="bstats"><div><b>${p.completed}</b><span>tasks done</span></div><div><b>${gnot(p.earned)}</b><span>GNOT earned</span></div></div>
  </${tag}>`;
}

async function share(a) {
  const url = `${location.origin}/app#/u/${a}`;
  try {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ title: "Gild profile", url });
    else { await navigator.clipboard.writeText(url); toast("Profile link copied."); }
  } catch {}
}

// ----- badge and grants -----

// The badge is an SVG served by /badge/<address> (web/api/badge.js), read
// live from the board, so it can sit in a GitHub README or any web page.
function badgeBox(a, name) {
  const url = `${location.origin}/badge/${a}`;
  const md = `[![${name ? esc(name) + " on Gild" : "Gild work record"}](${url})](${location.origin}/app#/u/${a})`;
  return `<section class="sidebox" id="badgebox" hidden style="margin-bottom:28px">
    <p class="eyebrow">Work badge</p>
    <p style="margin:0 0 14px"><img src="/badge/${esc(a)}" alt="Gild work badge" height="20"></p>
    <p class="note" style="margin:0 0 10px">Paste it into a GitHub README or a website. It updates from the chain every few minutes.</p>
    <textarea class="textarea mono" id="bdgmd" readonly style="min-height:72px;font-size:13px">${md}</textarea>
    <div class="pacts" style="margin-top:12px"><button class="btn sm" id="bdgcopy">${ICON.copy}Copy markdown</button></div>
  </section>`;
}

async function grantStatus(a) {
  try { return await qjson(`StatusJSON("${addr(a)}")`, GRANTS); } catch { return null; }
}

// grantCard is shown on your own profile once grants/v0 is live.
function grantCard(g) {
  const head = `<p class="eyebrow">Builder grant</p>`;
  const src = `<a href="${GNOWEB_ROOT}/grants/v0" target="_blank" rel="noopener">How grants work</a>`;
  if (g.claimed) return `<section class="sidebox soft" style="margin-bottom:28px">${head}<p style="margin:0">You claimed your 5 GNOT builder grant. ${src}.</p></section>`;
  if (!g.eligible) {
    const need = Math.max(0, 2 - g.verified);
    return `<section class="sidebox soft" style="margin-bottom:28px">${head}<p style="margin:0">Get paid by ${need} more different poster${need === 1 ? "" : "s"} (5 GNOT or more each) to unlock a 5 GNOT builder grant. A separate realm checks your Gild record, so nobody has to approve you. ${src}.</p></section>`;
  }
  if (!g.canClaimNow) return `<section class="sidebox soft" style="margin-bottom:28px">${head}<p style="margin:0">Your record qualifies for a 5 GNOT grant, but the pool is empty or today's grants are taken. Try again later. ${src}.</p></section>`;
  return `<section class="sidebox" style="margin-bottom:28px">${head}
    <p style="margin:0 0 12px">Your Gild record qualifies you for a <b>5 GNOT builder grant</b>. The grants realm checked it on chain with one call. Nobody had to approve you.</p>
    <div class="field"><label for="gnote">What will you build with it?</label><input class="input" id="gnote" maxlength="280" placeholder="A Gno SDK for…"><span class="err" id="gnoteerr"></span></div>
    <button class="btn gold" id="claim">Claim 5 GNOT</button> <span class="note">${src}</span>
  </section>`;
}

// ----- profile page -----

async function profileView(a) {
  if (!ADDR_RE.test(a)) {
    view.innerHTML = `<div class="empty"><h2>That is not a Gno.land address</h2><p>Addresses start with g1.</p><a class="btn" href="#/">Back to the board</a></div>`;
    return;
  }
  const mine = a === wallet.address;
  view.innerHTML = `<a class="back" href="#/builders">← Builders</a><div class="skel" style="height:220px"></div><div class="skel" style="height:96px;margin-top:16px"></div>`;
  try {
    const [rec, bp, posted, doing, offers, arb] = await Promise.all([api.profile(a), people.one(a), api.posted(a), api.doing(a), mine ? api.invites(a) : null, mine ? api.arbitrating(a).catch(() => null) : null]);
    const openOffers = offers ? offers.items.filter((t) => t.status === "open" && t.deadline > now()) : [];
    const toDecide = arb ? arb.items.filter((t) => t.status === "disputed") : [];
    const gs = mine && live.grants ? await grantStatus(a) : null;
    const grantBox = gs ? grantCard(gs) : "";
    const section = (title, page, empty) => `<section><h2>${title} <span class="quiet" style="font-weight:500">${page.total}</span></h2><div class="list">${page.items.length ? page.items.map(card).join("") : `<div class="empty" style="padding:32px"><p style="margin:0">${empty}</p></div>`}</div></section>`;
    const actions = mine
      ? `<a class="btn gold" href="#/edit">${ICON.edit}${!bp || bp.legacy ? "Create profile" : bp.old ? "Move profile" : "Edit profile"}</a><button class="btn ghost" id="shr">${ICON.share}Share</button><button class="btn ghost" id="bdg">${ICON.badge}Get your badge</button>`
      : `<button class="btn ghost" id="shr">${ICON.share}Share</button><button class="btn ghost" id="bdg">${ICON.badge}Badge</button>${live.board1 || live.board2 ? `<a class="btn gold" href="#/post?to=${esc(a)}">Hire${bp?.name ? ` ${esc(bp.name.split(" ")[0])}` : ""}</a>` : `<a class="btn" href="#/post">Post a task</a>`}`;
    const nudge = mine && bp?.old
      ? `<div class="callout" style="margin-bottom:28px">Builders moved to a new version that counts work from every Gild board. <a href="#/edit"><b>Move your profile</b></a>. It takes one transaction and keeps everything you wrote.</div>`
      : mine && (!bp || bp.legacy)
      ? rec.completed > 0
        ? `<div class="callout ok" style="margin-bottom:28px">You have paid work on record. <a href="#/edit"><b>Create your builder profile</b></a> so people can find you.</div>`
        : `<div class="callout" style="margin-bottom:28px">Finish one paid task to unlock a builder profile. <a href="#/"><b>Find work</b></a></div>`
      : "";
    view.innerHTML = `
      <a class="back" href="#/builders">← Builders</a>
      ${nudge}
      <section class="phero">
        <div class="phead">
          ${avatar(a, bp?.github)}
          <div class="pid">
            <div class="bname"><h1>${esc(bp?.name || (mine ? "Your work" : "Builder"))}</h1>${bp ? openBadge(bp) : ""}</div>
            ${bp?.headline ? `<p class="phl">${esc(bp.headline)}</p>` : ""}
            <button class="addr mono" id="cpy" title="Copy address">${esc(short(a))}${ICON.copy}</button>
          </div>
          <div class="pact">${actions}</div>
        </div>
        ${bp?.bio ? `<p class="pbio">${esc(bp.bio)}</p>` : ""}
        ${bp ? skillTags(bp.skills) : ""}
        ${bp ? linkRow(bp) : ""}
        ${bp && !bp.legacy ? `<p class="note" style="margin-top:18px">Profile updated ${esc(rel(bp.updatedAt))} · on the list since ${esc(new Date(bp.joinedAt * 1000).toLocaleDateString("en-US", { month: "short", year: "numeric" }))}</p>` : ""}
      </section>
      ${badgeBox(a, bp?.name)}
      ${grantBox}
      <div class="stats">
        <div class="stat"><b>${rec.completed}</b><span>Tasks done</span></div>
        <div class="stat"><b>${gnot(rec.earned)}</b><span>GNOT earned</span></div>
        <div class="stat"><b>${rec.posted}</b><span>Tasks paid out</span></div>
        <div class="stat"><b>${gnot(rec.spent)}</b><span>GNOT paid</span></div>
        ${live.board2 ? `<div class="stat"><b>${rec.verified}</b><span>Verified posters</span></div>
        <div class="stat"><b>${rec.disputesRaised} / ${rec.disputesReceived}</b><span>Disputes raised / received</span></div>` : ""}
      </div>
      ${toDecide.length ? `<section style="margin-bottom:40px"><h2>Disputes for you to decide <span class="quiet" style="font-weight:500">${toDecide.length}</span></h2><p class="note" style="margin:-8px 0 16px">You are the arbiter on these tasks. Open one to choose the split.</p><div class="list">${toDecide.map(card).join("")}</div></section>` : ""}
      ${openOffers.length ? `<section style="margin-bottom:40px"><h2>Offers for you <span class="quiet" style="font-weight:500">${openOffers.length}</span></h2><p class="note" style="margin:-8px 0 16px">Posters offered these tasks to you directly. Only you can take them.</p><div class="list">${openOffers.map(card).join("")}</div></section>` : ""}
      <div class="cols">
        ${section(mine ? "Tasks you took" : "Tasks taken", doing, mine ? `None yet. <a href="#/">Find work</a>.` : "None yet.")}
        ${section(mine ? "Tasks you posted" : "Tasks posted", posted, mine ? `None yet. <a href="#/post">Post a task</a>.` : "None yet.")}
      </div>
      <p class="note" style="margin-top:40px">Tasks and earnings come straight from the Gild contract. Nobody can edit them, including the builder. Other Gno.land apps can read them with <span class="mono">Completed(addr)</span>, or gate on work that is harder to fake with <span class="mono">HasVerified(addr, n)</span>.</p>`;
    if (bp?.name) document.title = `Gild — ${bp.name}`;
    $("#shr").onclick = () => share(a);
    $("#bdg").onclick = () => { const box = $("#badgebox"); box.hidden = !box.hidden; if (!box.hidden) box.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
    $("#bdgcopy").onclick = async () => { try { await navigator.clipboard.writeText($("#bdgmd").value); toast("Badge markdown copied."); } catch {} };
    const claimBtn = $("#claim");
    if (claimBtn) claimBtn.onclick = async () => {
      const note = $("#gnote").value.trim();
      if (!note || note.length > 280 || /[\u0000-\u001F\u007F]/.test(note)) { $("#gnoteerr").textContent = "Say what you will build, in one line of up to 280 characters."; return; }
      const seen = async () => (await grantStatus(a))?.claimed === true;
      busy(claimBtn, true);
      const ok = await call("Claim", [note], 0, seen, GRANTS);
      busy(claimBtn, false);
      if (!ok) return;
      toast("Grant claimed. 5 GNOT is on its way to your wallet.");
      await refreshAfter(seen, (x) => x);
      wallet.balance = await balanceOf(wallet.address);
      paintWallet();
      profileView(a);
    };
    $("#cpy").onclick = async () => { try { await navigator.clipboard.writeText(a); toast("Address copied."); } catch {} };
  } catch (e) {
    view.innerHTML = failBox(e);
  }
}

// ----- directory -----

async function buildersView() {
  view.innerHTML = `
    <div class="head"><div><h1>Builders</h1><p class="sub">People with paid work on Gild. Their numbers come from the contract, so they can't be padded.</p></div><div id="bme"></div></div>
    <div class="dirbar">
      <label class="search">${ICON.search}<input id="q" type="search" placeholder="Search names, skills or headlines" autocomplete="off"></label>
      <label class="switch sm"><input type="checkbox" id="onlyopen"><span></span>Open to work</label>
      <select class="select" id="sort" aria-label="Sort"><option value="tasks">Most tasks</option><option value="earned">Most earned</option><option value="new">Newest</option></select>
    </div>
    <div class="chips" id="skills" style="margin-bottom:20px"></div>
    <div class="list" id="blist"><div class="skel"></div><div class="skel"></div></div>`;

  const me = $("#bme");
  if (wallet.address) me.innerHTML = `<a class="btn ghost" href="#/edit">${ICON.edit}Your profile</a>`;
  else { me.innerHTML = `<button class="btn ghost" id="bc">Connect to join</button>`; $("#bc").onclick = connect; }

  let all;
  try { all = await people.list(); } catch (e) { $("#blist").innerHTML = failBox(e); return; }

  const counts = {};
  all.forEach((p) => p.skills.forEach((s) => (counts[s] = (counts[s] || 0) + 1)));
  const top = Object.keys(counts).sort((x, y) => counts[y] - counts[x]).slice(0, 10);
  let skill = "";
  const chips = $("#skills");
  const paintChips = () => {
    chips.innerHTML = top.length ? [`<button class="chip${skill ? "" : " on"}" data-s="">All</button>`, ...top.map((s) => `<button class="chip${skill === s ? " on" : ""}" data-s="${esc(s)}">${esc(s)}</button>`)].join("") : "";
  };
  chips.onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; skill = b.dataset.s; paintChips(); paint(); };

  const paint = () => {
    const q = $("#q").value.trim().toLowerCase();
    const open = $("#onlyopen").checked;
    const sort = $("#sort").value;
    let list = all.filter((p) =>
      (!open || p.open) &&
      (!skill || p.skills.includes(skill)) &&
      (!q || [p.name, p.headline, p.address, ...p.skills].join(" ").toLowerCase().includes(q)));
    list.sort((x, y) => sort === "new" ? y.joinedAt - x.joinedAt : sort === "earned" ? y.earned - x.earned : y.completed - x.completed || y.earned - x.earned);
    $("#blist").innerHTML = !all.length
      ? `<div class="empty"><h2>Nobody has joined yet</h2><p>Finish one paid task on Gild, then make your profile.</p><a class="btn" href="#/">Find work</a></div>`
      : list.length ? list.map((p) => builderCard(p)).join("")
      : `<div class="empty"><h2>No one matches</h2><p>Try a different search or skill.</p></div>`;
  };
  paintChips();
  paint();
  $("#q").oninput = paint;
  $("#onlyopen").onchange = paint;
  $("#sort").onchange = paint;
}

// ----- editor -----

async function editView() {
  if (!wallet.address) {
    view.innerHTML = `<div class="empty"><h2>Connect to edit your profile</h2><p>Your profile is tied to your wallet address. Only you can change it.</p><button class="btn" id="c">Connect wallet</button></div>`;
    $("#c").onclick = connect;
    return;
  }
  view.innerHTML = `<div class="skel" style="height:420px"></div>`;
  let rec, cur, live;
  try {
    [rec, cur, live] = await Promise.all([api.profile(wallet.address), people.one(wallet.address), v1Live()]);
  } catch (e) { view.innerHTML = failBox(e); return; }

  if (rec.completed < 1) {
    view.innerHTML = `<a class="back" href="#/builders">← Builders</a><div class="empty"><h2>Finish one paid task first</h2><p>Builder profiles are only for people with paid work on Gild. It keeps the list honest.</p><a class="btn" href="#/">Find work</a></div>`;
    return;
  }

  const legacy = !cur || cur.legacy;
  const moving = !!cur?.old;
  const s = {
    name: legacy ? "" : cur.name,
    headline: cur?.headline || "",
    bio: legacy ? "" : cur.bio,
    skills: legacy ? [] : [...cur.skills],
    website: cur?.website || "",
    github: legacy ? "" : cur.github,
    x: legacy ? "" : cur.x,
    open: legacy ? true : cur.open,
  };

  view.innerHTML = `
    <a class="back" href="#/u/${esc(wallet.address)}">← Your profile</a>
    <div class="head"><div><h1>${legacy ? "Create your profile" : moving ? "Move your profile" : "Edit profile"}</h1><p class="sub">This is what people see on the Builders list. Your tasks and earnings are added from Gild.</p></div></div>
    ${live ? "" : `<div class="callout warn" style="margin-bottom:24px">Profiles are waiting to be enabled on Gno.land. You can fill this in now; saving opens once the network enables it.</div>`}
    ${legacy && cur ? `<div class="callout" style="margin-bottom:24px">We filled in your headline and link from your old entry. Add a name and skills to finish.</div>` : ""}
    ${moving ? `<div class="callout" style="margin-bottom:24px">Builders moved to a new version that counts work from every Gild board. Everything below is from your current profile. Save once to move it.</div>` : ""}
    <div class="postgrid">
      <form class="form" id="pf" novalidate>
        <div class="row2">
          <div class="field"><label for="f-name">Name</label><input class="input" id="f-name" maxlength="40" placeholder="Ada Lovelace" autocomplete="name"><span class="err" data-for="name"></span></div>
          <div class="field"><label>Availability</label><label class="switch"><input type="checkbox" id="f-open"><span></span>Open to work</label></div>
        </div>
        <div class="field"><label for="f-headline">Headline</label><input class="input" id="f-headline" maxlength="160" placeholder="Gno realms, tests and docs"><div class="count"><span id="c-headline">0</span>/160</div><span class="err" data-for="headline"></span></div>
        <div class="field"><label for="f-bio">About <span class="quiet" style="font-weight:400">(optional)</span></label><textarea class="textarea" id="f-bio" maxlength="600" placeholder="What you've built, what you like working on, how to reach you."></textarea><div class="count"><span id="c-bio">0</span>/600</div><span class="err" data-for="bio"></span></div>
        <div class="field"><label for="f-skill">Skills <span class="quiet" style="font-weight:400">(up to 6)</span></label>
          <div class="taginput" id="ti"><span id="tlist"></span><input id="f-skill" maxlength="24" placeholder="Type a skill, press Enter"></div>
          <div class="chips" id="sugg"></div><span class="err" data-for="skills"></span></div>
        <div class="field"><label for="f-website">Website <span class="quiet" style="font-weight:400">(optional)</span></label><input class="input" id="f-website" maxlength="200" placeholder="https://you.dev" inputmode="url"><span class="err" data-for="website"></span></div>
        <div class="row2">
          <div class="field"><label for="f-github">GitHub <span class="quiet" style="font-weight:400">(optional)</span></label><div class="affix"><span>github.com/</span><input class="input" id="f-github" maxlength="39" placeholder="username"></div><span class="hint">Your profile photo comes from this GitHub account.</span><span class="err" data-for="github"></span></div>
          <div class="field"><label for="f-x">X <span class="quiet" style="font-weight:400">(optional)</span></label><div class="affix"><span>@</span><input class="input" id="f-x" maxlength="15" placeholder="handle"></div><span class="err" data-for="x"></span></div>
        </div>
        <div class="formbar">
          <button class="btn gold" id="save" type="submit"${live ? "" : " disabled"}>${legacy ? "Publish profile" : moving ? "Move profile" : "Save changes"}</button>
          <a class="btn ghost" href="#/u/${esc(wallet.address)}">Cancel</a>
          ${!legacy && !moving ? `<button class="btn danger" id="leave" type="button" style="margin-left:auto">Remove from list</button>` : ""}
        </div>
        <p class="note">Saving sends one transaction from your wallet. Only your address can change this profile.</p>
      </form>
      <aside class="side">
        <p class="eyebrow">Preview</p>
        <div id="pv"></div>
        <div class="sidebox soft"><p class="eyebrow">Good profiles</p><ul class="ticks">
          <li>Say what you do in the headline, not your job title</li>
          <li>Pick skills people search for, like gno or docs</li>
          <li>Link to work people can check</li></ul></div>
      </aside>
    </div>`;

  const f = (k) => $(`#f-${k}`);
  f("name").value = s.name; f("headline").value = s.headline; f("bio").value = s.bio;
  f("website").value = s.website; f("github").value = s.github; f("x").value = s.x; f("open").checked = s.open;

  const errs = () => {
    const e = {};
    if (!s.name || s.name.length > LIMITS.name) e.name = "Add a name, up to 40 characters.";
    if (!s.headline || s.headline.length > LIMITS.headline) e.headline = "Add a headline, up to 160 characters.";
    if (s.bio.length > LIMITS.bio) e.bio = "Keep it under 600 characters.";
    if (/[\u0000-\u0009\u000B-\u001F\u007F]/.test(s.name + s.headline + s.bio)) e.bio = "Remove hidden control characters.";
    if (s.skills.length > LIMITS.skills) e.skills = "Up to 6 skills.";
    if (s.website && (!LINK_RE.test(s.website) || s.website.length > 200)) e.website = "Use a link that starts with https://";
    if (s.github && !GH_RE.test(s.github)) e.github = "Just the username, like octocat.";
    if (s.x && !X_RE.test(s.x)) e.x = "Just the handle, letters, numbers or _.";
    return e;
  };
  let touched = false;
  const paint = () => {
    $("#c-headline").textContent = s.headline.length;
    $("#c-bio").textContent = s.bio.length;
    $("#tlist").innerHTML = s.skills.map((t, i) => `<span class="tag">${esc(t)}<button type="button" data-i="${i}" aria-label="Remove ${esc(t)}">×</button></span>`).join("");
    f("skill").hidden = s.skills.length >= LIMITS.skills;
    $("#sugg").innerHTML = SUGGEST.filter((t) => !s.skills.includes(t)).slice(0, 7).map((t) => `<button type="button" class="chip sm" data-add="${t}">+ ${t}</button>`).join("");
    $("#sugg").hidden = s.skills.length >= LIMITS.skills;
    const preview = { address: wallet.address, ...s, name: s.name || "Your name", completed: rec.completed, earned: rec.earned };
    $("#pv").innerHTML = builderCard(preview, { static: true }) + (s.bio || s.website || s.github || s.x ? `<div class="sidebox">${s.bio ? `<p class="pbio" style="margin:0 0 12px">${esc(s.bio)}</p>` : ""}${linkRow(s)}</div>` : "");
    const e = touched ? errs() : {};
    document.querySelectorAll("[data-for]").forEach((el) => (el.textContent = e[el.dataset.for] || ""));
  };
  const addSkill = (raw) => {
    const t = raw.trim().toLowerCase().replace(/,+$/, "");
    if (!t) return;
    if (!SKILL_RE.test(t)) { touched = true; $('[data-for="skills"]').textContent = "Letters, numbers, spaces and + # . - only, up to 24."; return; }
    if (!s.skills.includes(t) && s.skills.length < LIMITS.skills) s.skills.push(t);
    f("skill").value = "";
    paint();
  };

  for (const k of ["name", "headline", "bio", "website"]) f(k).addEventListener("input", () => { s[k] = f(k).value.replace(/\r\n/g, "\n").trim(); paint(); });
  f("github").addEventListener("input", () => { s.github = f("github").value.trim().replace(/^@/, "").replace(/^https?:\/\/github\.com\//i, "").replace(/\/$/, ""); paint(); });
  f("x").addEventListener("input", () => { s.x = f("x").value.trim().replace(/^@/, "").replace(/^https?:\/\/(x|twitter)\.com\//i, ""); paint(); });
  f("open").onchange = () => { s.open = f("open").checked; paint(); };
  f("skill").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addSkill(f("skill").value); }
    else if (e.key === "Backspace" && !f("skill").value && s.skills.length) { s.skills.pop(); paint(); }
  });
  f("skill").addEventListener("blur", () => addSkill(f("skill").value));
  $("#ti").onclick = (e) => {
    const b = e.target.closest("[data-i]");
    if (b) { s.skills.splice(+b.dataset.i, 1); paint(); } else f("skill").focus();
  };
  $("#sugg").onclick = (e) => { const b = e.target.closest("[data-add]"); if (b) addSkill(b.dataset.add); };
  paint();

  $("#pf").onsubmit = async (e) => {
    e.preventDefault();
    touched = true;
    paint();
    const bad = errs();
    const first = Object.keys(bad)[0];
    if (first) { (f(first === "skills" ? "skill" : first) || f("name")).focus(); return; }
    const btn = $("#save");
    busy(btn, true);
    const want = JSON.stringify([s.name, s.headline, s.bio, s.skills, s.website, s.github, s.x, s.open]);
    const seen = async () => {
      const p = await qjson(`ProfileJSON("${wallet.address}")`, PROFILES);
      return p && JSON.stringify([p.name, p.headline, p.bio, p.skills, p.website, p.github, p.x, p.open]) === want;
    };
    const ok = await call("SetProfile", [s.name, s.headline, s.bio, s.skills.join(","), s.website, s.github, s.x, s.open ? "true" : "false"], 0, seen, PROFILES);
    busy(btn, false);
    if (!ok) return;
    toast(legacy ? "Your profile is live." : "Profile saved.");
    await refreshAfter(seen, (x) => x);
    location.hash = `#/u/${wallet.address}`;
  };

  const leave = $("#leave");
  if (leave) leave.onclick = async () => {
    if (!confirm("Remove your profile from the Builders list? Your Gild record stays.")) return;
    busy(leave, true);
    const seen = async () => (await qjson(`ProfileJSON("${wallet.address}")`, PROFILES)) === null;
    const ok = await call("Leave", [], 0, seen, PROFILES);
    busy(leave, false);
    if (!ok) return;
    toast("You're off the list. Your Gild record stays.");
    await refreshAfter(seen, (x) => x);
    location.hash = "#/builders";
  };
}

async function meView() {
  if (wallet.address) return profileView(wallet.address);
  view.innerHTML = `<div class="empty"><h2>Connect to see your work</h2><p>Your posted tasks, taken tasks, earnings and builder profile.</p><button class="btn" id="c">Connect wallet</button></div>`;
  $("#c").onclick = connect;
}

// ---------- practice mode ----------
//
// A walkthrough of one task, played out in the browser. Nothing here touches
// the chain or a wallet; it shows exactly what the contract does at each step
// so people can learn the flow before using real (test) GNOT.

function practiceView() {
  const REWARD = 10;
  const st = {
    step: 0, // 0 post, 1 take, 2 submit, 3 review, 4 done
    status: "draft",
    end: "",
    poster: 50, contract: 0, doer: 5,
    record: 0, changes: false, days: 0,
    share: 0, arbiter: true,
    log: [],
  };
  const call = (fn, args, who, note) => st.log.unshift({ fn, args, who, note });
  const STEPS = ["Post", "Take", "Send work", "Review", "Paid"];
  const ROLE = { poster: "Mia, the poster", doer: "Leo, the doer", arbiter: "Ana, the arbiter" };

  view.innerHTML = `
    <a class="back" href="#/">← Board</a>
    <div class="head"><div>
      <p class="eyebrow" style="margin:0 0 10px">Practice mode · nothing here touches the chain</p>
      <h1>Try a task from start to finish</h1>
      <p class="sub">Play the poster, the doer and the arbiter. Watch where the money is at every step, and which contract function runs.</p>
    </div></div>
    <ol class="pstep" id="pstep">${STEPS.map((s, i) => `<li data-i="${i}"><i>${i + 1}</i>${s}</li>`).join("")}</ol>
    <div class="pgrid">
      <section class="pstage" id="pstage" aria-live="polite"></section>
      <aside class="side">
        <div class="sidebox">
          <p class="eyebrow">Where the money is</p>
          <div class="ledger" id="ledger"></div>
        </div>
        <div class="sidebox soft">
          <p class="eyebrow">Contract calls</p>
          <ol class="plog" id="plog"></ol>
        </div>
      </aside>
    </div>`;

  const money = () => {
    const row = (k, label, v, cls = "") => `<div class="lrow ${cls}" data-k="${k}"><span>${label}</span><b>${v} <small>GNOT</small></b></div>`;
    $("#ledger").innerHTML =
      row("poster", "Mia's wallet", st.poster) +
      row("contract", "Gild contract", st.contract, "vault") +
      row("doer", "Leo's wallet", st.doer) +
      `<div class="lrec"><span>Leo's work record</span><b>${st.record} paid task${st.record === 1 ? "" : "s"}</b></div>`;
    $("#plog").innerHTML = st.log.length
      ? st.log.map((l) => `<li><code>${esc(l.fn)}(${esc(l.args)})</code><span>${esc(l.who)} · ${esc(l.note)}</span></li>`).join("")
      : `<li class="quiet">No calls yet.</li>`;
    $("#pstep").querySelectorAll("li").forEach((li) => {
      const i = +li.dataset.i;
      const at = st.step === 5 ? 3 : st.step; // the arbiter's screen is part of Review
      li.className = i < at ? "done" : i === at ? "on" : "";
    });
  };
  const flash = (...keys) => keys.forEach((k) => {
    const el = $(`#ledger [data-k="${k}"]`);
    if (el) { el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); }
  });

  const taskCard = () => `
    <div class="card preview" style="cursor:default">
      <div><h3>Translate the Gild docs page into Spanish</h3>
      <div class="meta" style="margin-top:10px">${st.status === "draft" ? `<span class="pill">Draft</span>` : pill(st.status)}<span class="cat">translation</span><span>Due in 7 days</span></div></div>
      <div class="amt">${REWARD}<small>GNOT</small></div>
    </div>`;
  const as = (role) => `<div class="prole ${role}"><span></span>You are ${ROLE[role]}</div>`;
  const choice = (id, label, cls = "") => `<button class="btn ${cls}" data-go="${id}">${label}</button>`;

  const screens = {
    0: () => `${as("poster")}${taskCard()}
      <p class="ptext">Mia needs a page translated. She posts the task and sends the reward with it. The contract keeps the ${REWARD} GNOT, not Gild and not Mia.</p>
      <div class="pacts">${choice("post", `Lock ${REWARD} GNOT and post`, "gold")}</div>`,
    1: () => `${as("doer")}${taskCard()}
      <p class="ptext">Leo sees the task. The reward is already locked, so he knows the money is there before he starts. Taking it means nobody else can.</p>
      <div class="pacts">${choice("take", "Take this task", "gold")}${choice("cancel", "Or: Mia cancels before anyone takes it", "ghost")}</div>`,
    2: () => `${as("doer")}${taskCard()}
      <p class="ptext">Leo does the work and sends a link to it.</p>
      <div class="field"><label>Link to your work</label><input class="input" value="https://github.com/leo/gild-docs-es/pull/1" readonly></div>
      <div class="pacts">${choice("submit", "Send work", "gold")}</div>`,
    3: () => `${as("poster")}${taskCard()}
      <p class="ptext">Mia checks the work. She can approve it, or ask for changes once. If she says nothing for 7 days, Leo can claim the reward himself.</p>
      ${st.changes ? `<p class="callout warn">Mia already asked for changes once. Now she approves or disputes. If she stays silent for 7 days, Leo can claim.</p>` : ""}
      <div class="pacts">${choice("approve", `Approve and pay ${REWARD} GNOT`, "gold")}${st.changes ? "" : choice("changes", "Ask for changes", "ghost")}${choice("silent", "Or: Mia goes silent for 7 days", "ghost")}</div>
      <div class="pfork">
        <p class="eyebrow" style="margin:0 0 8px">Not what she asked for?</p>
        <p class="ptext" style="margin:0 0 12px">Mia can dispute the work before the 7 days end. If she named an arbiter when posting, the arbiter decides the split. With no arbiter, she must ask for changes once first, and a dispute then splits the reward 50/50.</p>
        <div class="pacts">${choice("dispute", "Dispute it: Ana, the arbiter, decides", "danger")}${st.changes ? choice("split", "Dispute it with no arbiter: 50/50", "ghost") : ""}</div>
      </div>`,
    5: () => `${as("arbiter")}${taskCard()}
      <p class="ptext">Mia disputed the work: <i>"Half the page is still in English."</i> Ana was named as the arbiter when the task was posted. She reads the task, the work and the reason, then picks Leo's share. Nobody else can decide, and if Ana does nothing for 14 days, either side can split it 50/50.</p>
      <div class="field"><label for="pshare">Leo's share: <b id="psv">70</b>%</label><input id="pshare" type="range" min="0" max="100" step="10" value="70" style="width:100%"><span class="hint">100% pays Leo in full and counts on his record. 0% refunds Mia.</span></div>
      <div class="pacts">${choice("resolve", "Decide and pay out", "gold")}</div>`,
    4: () => {
      const refunded = st.end === "refund";
      const split = st.end === "split";
      const toLeo = REWARD * st.share / 100;
      return `<div class="pdone">
        <div class="pseal">${refunded ? "↩" : split ? "⚖" : "✓"}</div>
        <h2>${refunded ? "Refunded" : split ? `Dispute settled: ${st.share}% to Leo` : st.end === "silence" ? "Leo claimed after 7 days of silence" : "Paid on approval"}</h2>
        <p class="ptext">${refunded
          ? `Nobody had taken the task, so Mia got all ${REWARD} GNOT back. Once someone takes a task, the poster can only cancel if no work arrives by the deadline.`
          : split
          ? `${st.arbiter ? "Ana decided" : "With no arbiter, the contract split it"}: ${toLeo} GNOT to Leo and ${REWARD - toLeo} GNOT back to Mia, in the same transaction. ${st.share === 100 ? "A full payout counts on Leo's work record." : "A split does not count as a completed task."} The dispute now shows on both public profiles, so people who dispute a lot, or whose work is often disputed, are easy to spot.`
          : `The contract sent ${REWARD} GNOT straight to Leo and added the task to his public work record. Other Gno.land apps can now check it: Builders lets him in, and tasks that ask for 1 paid task are open to him.`}</p>
        <div class="pacts" style="justify-content:center">
          <a class="btn gold" href="#/">Find a real task</a>
          <a class="btn ghost" href="#/post">Post a real task</a>
          <button class="btn ghost" data-go="again">Play again</button>
        </div>
        <p class="note" style="margin-top:18px">For the real thing you need the free <a href="https://adena.app" target="_blank" rel="noopener">Adena wallet</a>${FAUCET ? ` and test GNOT from the <a href="${FAUCET}" target="_blank" rel="noopener">faucet</a>. Test GNOT has no real value.` : ` and a little GNOT for network fees. Or <a href="?net=testnet#/">try it on the testnet</a> with free test GNOT.`}</p>
      </div>`;
    },
  };

  const paint = () => {
    $("#pstage").innerHTML = screens[st.step]();
    money();
    const r = $("#pshare");
    if (r) r.oninput = () => ($("#psv").textContent = r.value);
  };
  const go = {
    post: () => { st.poster -= REWARD; st.contract += REWARD; st.status = "open"; st.step = 1; call("Post", `"Translate…", …, send ${REWARD} GNOT`, "Mia", "reward locked"); flash("poster", "contract"); },
    cancel: () => { st.poster += REWARD; st.contract -= REWARD; st.status = "refunded"; st.end = "refund"; st.step = 4; call("Cancel", "1", "Mia", "full refund"); flash("poster", "contract"); },
    take: () => { st.status = "taken"; st.step = 2; call("Take", "1", "Leo", "only Leo can work on it now"); },
    submit: () => { st.status = "in_review"; st.step = 3; call("Submit", `1, "https://…/pull/1"`, "Leo", "7-day review clock starts"); },
    changes: () => { st.changes = true; st.status = "taken"; st.step = 2; call("RequestChanges", `1, "Fix the headings"`, "Mia", "back to Leo, once"); },
    approve: () => { st.contract -= REWARD; st.doer += REWARD; st.record += 1; st.status = "paid"; st.end = "approval"; st.step = 4; call("Approve", "1", "Mia", `${REWARD} GNOT to Leo`); flash("contract", "doer"); },
    dispute: () => { st.arbiter = true; st.status = "disputed"; st.step = 5; call("Dispute", `1, "Half the page is still in English"`, "Mia", "waiting for the arbiter"); },
    resolve: () => {
      const pct = Number($("#pshare").value);
      const toLeo = REWARD * pct / 100;
      st.share = pct; st.contract -= REWARD; st.doer += toLeo; st.poster += REWARD - toLeo;
      if (pct === 100) st.record += 1;
      st.status = pct === 100 ? "paid" : pct === 0 ? "refunded" : "split"; st.end = "split"; st.step = 4;
      call("Resolve", `1, ${pct}`, "Ana", `${toLeo} GNOT to Leo, ${REWARD - toLeo} to Mia`); flash("contract", "doer", "poster");
    },
    split: () => {
      st.arbiter = false; st.share = 50; st.contract -= REWARD; st.doer += REWARD / 2; st.poster += REWARD / 2;
      st.status = "split"; st.end = "split"; st.step = 4;
      call("Dispute", `1, "Still not right"`, "Mia", "no arbiter: split 50/50 at once"); flash("contract", "doer", "poster");
    },
    silent: () => { st.contract -= REWARD; st.doer += REWARD; st.record += 1; st.status = "paid"; st.end = "silence"; st.step = 4; call("ClaimAfterSilence", "1", "Leo", `7 days passed, ${REWARD} GNOT to Leo`); flash("contract", "doer"); },
    again: () => practiceView(),
  };
  $("#pstage").onclick = (e) => {
    const b = e.target.closest("[data-go]");
    if (!b) return;
    go[b.dataset.go]();
    if (b.dataset.go !== "again") paint();
  };
  paint();
}

// ---------- router ----------

function route() {
  const [h, q] = location.hash.replace(/^#\/?/, "").split("?");
  const params = new URLSearchParams(q || "");
  const [page, arg] = h.split("/");
  const navKey = page === "edit" ? "builders" : page === "u" ? (arg === wallet.address ? "me" : "builders") : page === "t" || page === "t2" || page === "task" ? "board" : page || "board";
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === navKey));
  window.scrollTo(0, 0);
  if ((page === "task" || page === "t" || page === "t2") && /^\d{1,15}$/.test(arg || "")) {
    document.title = `Gild — Task #${arg}`;
    // Mainnet has only the v2 board, so older links (#/task/N, #/t/N), such as
    // the ones the deployed realm page renders, open the v2 task.
    const b = page === "t2" || !NET.legacy ? "v2" : page === "t" ? "v1" : "v0";
    return taskView(arg, b);
  }
  if (page === "post") { document.title = "Gild — Post a task"; return postView(params); }
  if (page === "practice") { document.title = "Gild — Practice"; return practiceView(); }
  if (page === "u") { document.title = "Gild — Profile"; return profileView(decodeURIComponent(arg || "")); }
  if (page === "me") { document.title = "Gild — My tasks"; return meView(); }
  if (page === "builders") { document.title = "Gild — Builders"; return buildersView(); }
  if (page === "edit") { document.title = "Gild — Edit profile"; return editView(); }
  document.title = "Gild — Find work";
  return boardView();
}

async function init() {
  $("#netlabel").textContent = NET.label;
  const other = NET.key === "mainnet" ? "testnet" : "mainnet";
  $("#netswitch").textContent = `Switch to ${other}`;
  $("#netswitch").href = `?net=${other}#/`;
  $("#realm-link").href = `${GNOWEB_ROOT}/gild/${NET.legacy ? "v0" : "v2"}`;
  detect().then(() => { if (live.board1 || live.board2) $("#realm-link").href = `${GNOWEB_ROOT}/gild/${newest()}`; });
  $("#wallet").onclick = async () => {
    if (wallet.address) location.hash = "#/me";
    else await connect();
  };
  window.addEventListener("hashchange", route);
  route();
  // Restore a past connection silently. GetAccount does not open a pop-up.
  const a = await waitForAdena();
  if (a) {
    try {
      if (await readAccount()) { paintWallet(); route(); }
    } catch {}
    a.On?.("changedAccount", async () => { await readAccount(); paintWallet(); route(); });
    a.On?.("changedNetwork", async () => { await readAccount(); paintWallet(); });
  }
}

init();
