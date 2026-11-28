// Gild web app. Reads the realm over Gno RPC and writes through the Adena wallet.
// No backend: every number on screen comes from the chain.

const CHAIN_ID = "onyx-1";
const CHAIN_NAME = "Gno.land Onyx";
const RPC = "https://rpc.onyx.testnets.gno.land:443";
const OWNER = "g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6";
const REALM = `gno.land/r/${OWNER}/gild/v0`;
const GNOWEB = `https://onyx.testnets.gno.land/r/${OWNER}/gild/v0`;
const BUILDERS = `gno.land/r/${OWNER}/builders/v0`;
const FAUCET = "https://faucet.gno.land";
const UGNOT = 1_000_000;
const MIN_REWARD = 1; // GNOT
const PAGE = 20;
const CATEGORIES = ["code", "docs", "design", "testing", "translation", "other"];
const STATUS = { open: "Open", taken: "In progress", in_review: "In review", paid: "Paid", refunded: "Refunded" };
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

const api = {
  stats: () => qjson("StatsJSON()"),
  task: (id) => qjson(`TaskJSON(${int(id)})`),
  tasks: (filter, offset) => qjson(`TasksJSON("${filter === "all" ? "all" : "open"}", ${int(offset)}, ${PAGE})`),
  posted: (a, offset = 0) => qjson(`PosterTasksJSON("${addr(a)}", ${int(offset)}, ${PAGE})`),
  doing: (a, offset = 0) => qjson(`DoerTasksJSON("${addr(a)}", ${int(offset)}, ${PAGE})`),
  profile: (a) => qjson(`ProfileJSON("${addr(a)}")`),
  builders: (offset = 0) => qjson(`BuildersJSON(${int(offset)}, 50)`, BUILDERS),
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
    toast(`Install the <a href="https://adena.app" target="_blank" rel="noopener">Adena wallet</a> to continue. It is free.`, true, 8000);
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
    bar.innerHTML = `Your wallet is on ${esc(wallet.chainId)}. Gild runs on Onyx. <button class="btn sm ghost" id="switch">Switch network</button>`;
    $("#switch").onclick = switchNetwork;
  } else if (wallet.address && wallet.balance === 0) {
    bar.hidden = false;
    bar.innerHTML = `Your wallet has no test GNOT yet. <a href="${FAUCET}" target="_blank" rel="noopener"><b>Get free GNOT from the faucet</b></a>`;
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
  if (/insufficient/i.test(msg)) return `Not enough GNOT for this and the network fee. <a href="${FAUCET}" target="_blank" rel="noopener">Get test GNOT</a>.`;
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
function avatar(addr) {
  let h = 0;
  for (const c of addr) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = 30 + (h % 20), b = (h >> 8) % 360;
  return `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="av${h}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${a + 12} 70% 82%)"/><stop offset="1" stop-color="hsl(${b} 22% 30%)"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#av${h})"/></svg>`;
}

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

function card(t) {
  const due = t.status === "open" || t.status === "taken"
    ? (t.deadline > now() ? `Due ${rel(t.deadline)}` : "Deadline passed")
    : t.status === "in_review" ? "Work sent" : date(t.closedAt);
  return `<a class="card" href="#/task/${t.id}">
    <div>
      <h3>${esc(t.title)}</h3>
      <div class="meta" style="margin-top:10px">${pill(t.status)}<span class="cat">${esc(t.category)}</span><span>${esc(due)}</span><span>#${t.id}</span></div>
    </div>
    <div class="amt">${gnot(t.reward)}<small>GNOT</small></div>
  </a>`;
}

async function boardView() {
  let filter = sessionStorage.getItem("gild.filter") || "open";
  view.innerHTML = `
    <div class="head">
      <div><h1>Find work</h1><p class="sub">Every reward below is already locked in the contract.</p></div>
      <a class="btn" href="#/post">Post a task</a>
    </div>
    <div class="stats" id="stats">${[0, 1, 2, 3].map(() => `<div class="stat"><b>&nbsp;</b><span>&nbsp;</span></div>`).join("")}</div>
    <div class="head" style="margin-bottom:16px;align-items:center">
      <div class="tabs" role="tablist">
        <button data-f="open" role="tab">Open</button>
        <button data-f="all" role="tab">All tasks</button>
      </div>
    </div>
    <div class="list" id="list"></div>
    <div class="more"><button class="btn ghost hidden" id="more">Show more</button></div>`;

  api.stats().then((s) => {
    $("#stats").innerHTML = `
      <div class="stat"><b>${s.open}</b><span>Open tasks</span></div>
      <div class="stat"><b>${gnot(s.locked)}</b><span>GNOT locked</span></div>
      <div class="stat"><b>${gnot(s.paid)}</b><span>GNOT paid out</span></div>
      <div class="stat"><b>${s.completed}</b><span>Tasks completed</span></div>`;
  }).catch(() => {});

  let offset = 0;
  const list = $("#list"), more = $("#more");
  async function load(reset) {
    if (reset) {
      offset = 0;
      list.innerHTML = `<div class="skel"></div><div class="skel"></div><div class="skel"></div>`;
    }
    try {
      const page = await api.tasks(filter, offset);
      if (reset) list.innerHTML = "";
      if (!page.items.length && offset === 0) {
        list.innerHTML = `<div class="empty"><h2>${filter === "open" ? "No open tasks right now" : "No tasks yet"}</h2><p>Post the first one. The reward is locked until the work is done.</p><a class="btn" href="#/post">Post a task</a></div>`;
      } else {
        list.insertAdjacentHTML("beforeend", page.items.map(card).join(""));
      }
      offset += page.items.length;
      more.classList.toggle("hidden", offset >= page.total);
    } catch (e) {
      list.innerHTML = failBox(e);
    }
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
  more.onclick = () => load(false);
  load(true);
}

async function taskView(id) {
  view.innerHTML = `<a class="back" href="#/">← All tasks</a><div class="skel" style="height:320px"></div>`;
  let t;
  try {
    t = await api.task(id);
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
  const past = t.deadline <= now();

  const steps = [
    ["Posted and locked", t.createdAt],
    ["Taken", t.takenAt],
    ["Work sent", t.submittedAt],
    [t.status === "refunded" ? "Refunded" : "Paid", t.closedAt],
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
        <div class="block"><h4>Progress</h4><ul class="timeline">${timeline}</ul></div>
      </article>
      <aside class="panel">
        <div class="big">${gnot(t.reward)}<small>GNOT</small></div>
        <ul class="rows">
          <li><span>Status</span><span>${pill(t.status)}</span></li>
          <li><span>Poster</span><span>${who(t.poster)}</span></li>
          <li><span>Doer</span><span>${who(t.doer)}</span></li>
          <li><span>Deadline</span><span title="${esc(date(t.deadline))}">${esc(date(t.deadline))}</span></li>
          ${t.claimableAt ? `<li><span>Auto-pay from</span><span>${esc(date(t.claimableAt))}</span></li>` : ""}
        </ul>
        <div class="act" id="act"></div>
      </aside>
    </div>`;

  const act = $("#act");
  const btn = (fn, label, cls = "") => `<button class="btn ${cls}" data-fn="${fn}">${label}</button>`;
  let html = "";

  if (!me && (t.status === "open" || t.status === "taken" || t.status === "in_review")) {
    html = `${btn("connect", "Connect wallet")}<p class="note">Connect Adena to take this task or act on it.</p>`;
  } else if (t.status === "open") {
    if (isPoster) {
      html = `<p class="callout">Waiting for a doer. You can cancel any time before someone takes it.</p>${btn("Cancel", "Cancel and refund", "danger")}`;
    } else if (past) {
      html = `<p class="callout">The deadline has passed. This task can no longer be taken.</p>`;
    } else {
      html = `${btn("Take", "Take this task", "gold")}<p class="note">Only you can work on it once you take it. Send your work before ${esc(date(t.deadline))}.</p>`;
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
        <p class="callout">Check the work. If you stay silent, the doer is paid on ${esc(date(t.claimableAt))}.</p>
        ${btn("Approve", "Approve and pay", "gold")}
        ${t.changesAsked ? `<p class="note">You already asked for changes once.</p>` : `
        <div class="field" style="margin-top:8px"><label for="note">Ask for changes (once)</label><textarea class="textarea" id="note" maxlength="1000" placeholder="What needs to change?" style="min-height:90px"></textarea><span class="err" id="noteerr"></span></div>
        ${btn("RequestChanges", "Ask for changes", "ghost")}`}`;
    } else if (isDoer) {
      html = now() >= t.claimableAt
        ? `<p class="callout ok">The poster did not answer in 7 days. You can claim the reward now.</p>${btn("ClaimAfterSilence", "Claim reward", "gold")}`
        : `<p class="callout">Your work is in review. If the poster does not answer, you can claim the reward ${esc(rel(t.claimableAt))}.</p>`;
    } else {
      html = `<p class="callout">Work was sent and is in review.</p>`;
    }
  } else if (t.status === "paid") {
    html = `<p class="callout ok">Paid to ${who(t.doer)} by ${t.paidBy === "silence" ? "auto-pay after 7 days" : "approval"}.</p>`;
  } else if (t.status === "refunded") {
    html = `<p class="callout">Cancelled. The reward went back to the poster.</p>`;
  }
  act.innerHTML = html;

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
      if (fn === "Cancel" && !confirm("Cancel this task and get the reward back?")) return;
      if (fn === "Release" && !confirm("Give this task back? Someone else can then take it.")) return;
      const changed = (n) => n && (n.status !== t.status || n.changesAsked !== t.changesAsked || n.workUrl !== t.workUrl);
      busy(b, true);
      const ok = await call(fn, args, 0, async () => changed(await api.task(t.id)));
      busy(b, false);
      if (!ok) return;
      toast(doneText(fn));
      await refreshAfter(() => api.task(t.id), changed);
      wallet.balance = await balanceOf(wallet.address);
      paintWallet();
      taskView(t.id);
    };
  });
}

function doneText(fn) {
  return {
    Take: "You took the task. Do the work and send the link.",
    Release: "You gave the task back.",
    Submit: "Work sent. The poster has 7 days to answer.",
    Approve: "Approved. The reward was paid.",
    RequestChanges: "Changes asked. The doer can send new work.",
    ClaimAfterSilence: "Reward claimed.",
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

function postView() {
  const draft = JSON.parse(sessionStorage.getItem("gild.draft") || "{}");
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
      <div class="summary"><div><b id="sum">—</b><div class="note">Locked now. Refund if nobody takes it.</div></div><button class="btn gold" id="go" type="submit">Lock reward and post</button></div>
      <span class="err" id="ferr"></span>
    </form>
    <aside class="side">
      <p class="eyebrow">Preview</p>
      <div class="card preview" aria-live="polite">
        <div>
          <h3 id="pv-title">Your task title</h3>
          <div class="meta" style="margin-top:10px"><span class="pill open">Open</span><span class="cat" id="pv-cat">code</span><span id="pv-due">Due in 7 days</span></div>
        </div>
        <div class="amt" id="pv-amt">10<small>GNOT</small></div>
      </div>
      <div class="sidebox">
        <p class="eyebrow">What happens next</p>
        <ol class="steps">
          <li><b>Reward locked.</b> It moves into the contract, not to Gild.</li>
          <li><b>One doer takes it.</b> Nobody else can work on it then.</li>
          <li><b>Work arrives.</b> Approve it, or ask for changes once.</li>
          <li><b>Paid.</b> On approval, or after 7 days of silence.</li>
        </ol>
      </div>
      <div class="sidebox soft">
        <p class="eyebrow">Your money is safe</p>
        <ul class="ticks">
          <li>Cancel any time before someone takes it</li>
          <li>Refund if no work arrives by the deadline</li>
          <li>No Gild fee. Only a small network fee</li>
        </ul>
      </div>
    </aside>
    </div>`;

  let category = draft.category || "code";
  const f = $("#f");
  const val = () => ({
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
    sessionStorage.setItem("gild.draft", JSON.stringify(v));
  };
  f.addEventListener("input", sync);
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
    if (!wallet.address && !(await connect())) return;
    if (wallet.balance != null && wallet.balance < ugnot + UGNOT) {
      err.innerHTML = `You need ${gnot(ugnot)} GNOT plus a little for the network fee. <a href="${FAUCET}" target="_blank" rel="noopener">Get test GNOT</a>.`;
      return;
    }
    const deadline = now() + v.days * 86400;
    const go = $("#go");
    busy(go, true);
    const before = await api.posted(wallet.address, 0).catch(() => ({ total: 0, items: [] }));
    const ok = await call("Post", [v.title, v.details, v.done, v.category, deadline], ugnot, async () => (await api.posted(wallet.address, 0)).total > before.total);
    busy(go, false);
    if (!ok) return;
    sessionStorage.removeItem("gild.draft");
    toast("Posted. The reward is locked.");
    let id = null;
    await refreshAfter(() => api.posted(wallet.address, 0), (p) => {
      if (p.total > before.total && p.items[0]) id = p.items[0].id;
      return id != null;
    });
    wallet.balance = await balanceOf(wallet.address);
    paintWallet();
    location.hash = id != null ? `#/task/${id}` : "#/";
  };
}

async function profileView(addr) {
  if (!ADDR_RE.test(addr)) {
    view.innerHTML = `<div class="empty"><h2>That is not a Gno.land address</h2><p>Addresses start with g1.</p><a class="btn" href="#/">Back to the board</a></div>`;
    return;
  }
  const mine = addr === wallet.address;
  view.innerHTML = `<a class="back" href="#/">← Board</a><div class="skel" style="height:240px"></div>`;
  try {
    const [p, posted, doing] = await Promise.all([api.profile(addr), api.posted(addr), api.doing(addr)]);
    const section = (title, page, empty) => `<section><h2>${title} <span class="quiet" style="font-weight:500">${page.total}</span></h2><div class="list">${page.items.length ? page.items.map(card).join("") : `<div class="empty" style="padding:32px"><p style="margin:0">${empty}</p></div>`}</div></section>`;
    view.innerHTML = `
      <a class="back" href="#/">← Board</a>
      <div class="prof">${avatar(addr)}<div><h1 style="font-size:32px">${mine ? "Your work" : "Builder"}</h1><div class="mono quiet" style="margin-top:6px;overflow-wrap:anywhere">${esc(addr)}</div></div></div>
      <div class="stats">
        <div class="stat"><b>${p.completed}</b><span>Tasks done</span></div>
        <div class="stat"><b>${gnot(p.earned)}</b><span>GNOT earned</span></div>
        <div class="stat"><b>${p.posted}</b><span>Tasks paid out</span></div>
        <div class="stat"><b>${gnot(p.spent)}</b><span>GNOT paid</span></div>
      </div>
      <div class="cols">
        ${section(mine ? "Tasks you took" : "Tasks taken", doing, mine ? `None yet. <a href="#/">Find work</a>.` : "None yet.")}
        ${section(mine ? "Tasks you posted" : "Tasks posted", posted, mine ? `None yet. <a href="#/post">Post a task</a>.` : "None yet.")}
      </div>
      <p class="note" style="margin-top:40px">This record lives on chain. Other Gno.land apps can read it with <span class="mono">Completed(addr)</span> and <span class="mono">HasCompleted(addr, n)</span>.</p>`;
  } catch (e) {
    view.innerHTML = failBox(e);
  }
}

// ---------- builders ----------

const LINK_RE = /^https:\/\/[^\s"<>`()[\]|]+$/;

function builderCard(b) {
  return `<div class="bcard">
    ${avatar(b.address)}
    <div class="bmain">
      <a class="mono" href="#/u/${esc(b.address)}">${esc(short(b.address))}</a>${b.address === wallet.address ? ' <span class="quiet">(you)</span>' : ""}
      <p>${esc(b.pitch)}</p>
      ${b.link ? `<a class="blink" href="${esc(b.link)}" target="_blank" rel="noopener nofollow ugc">${esc(b.link.replace(/^https:\/\//, ""))}</a>` : ""}
    </div>
    <div class="bstats"><div><b>${b.completed}</b><span>tasks done</span></div><div><b>${gnot(b.earned)}</b><span>GNOT earned</span></div></div>
  </div>`;
}

async function buildersView() {
  view.innerHTML = `
    <div class="head"><div><h1>Builders</h1><p class="sub">People with proven, paid work. Stats are read live from Gild.</p></div></div>
    <div class="postgrid">
      <div class="list" id="blist"><div class="skel"></div><div class="skel"></div></div>
      <aside class="side" id="bside"><div class="skel" style="height:220px"></div></aside>
    </div>`;

  let page;
  try {
    page = await api.builders(0);
  } catch (e) {
    $("#blist").innerHTML = failBox(e);
    $("#bside").innerHTML = "";
    return;
  }
  $("#blist").innerHTML = page.items.length
    ? page.items.map(builderCard).join("")
    : `<div class="empty"><h2>Nobody has joined yet</h2><p>Finish one paid task on Gild, then join here.</p><a class="btn" href="#/">Find work</a></div>`;

  const me = page.items.find((b) => b.address === wallet.address);
  const side = $("#bside");
  const about = `<div class="sidebox soft"><p class="eyebrow">How it works</p><ul class="ticks">
      <li>Only people with a paid Gild task can join</li>
      <li>Tasks done and GNOT earned come from the Gild contract</li>
      <li>Nobody can edit them, not even you</li></ul></div>`;

  if (!wallet.address) {
    side.innerHTML = `<div class="sidebox"><p class="eyebrow">Join the list</p><p class="note" style="margin-bottom:16px">Connect your wallet to check if you can join.</p><button class="btn" id="bc" style="width:100%">Connect wallet</button></div>${about}`;
    $("#bc").onclick = connect;
    return;
  }

  let done = 0;
  try { done = (await api.profile(wallet.address)).completed; } catch {}
  if (done < 1) {
    side.innerHTML = `<div class="sidebox"><p class="eyebrow">Join the list</p><p class="callout">You need one paid task first. Take a task, send the work, and get paid. Then come back.</p><a class="btn" href="#/" style="width:100%;margin-top:14px">Find work</a></div>${about}`;
    return;
  }

  side.innerHTML = `<form class="sidebox" id="bj" novalidate>
      <p class="eyebrow">${me ? "Your entry" : "Join the list"}</p>
      <p class="note" style="margin-bottom:14px">You have ${done} paid task${done === 1 ? "" : "s"}. ${me ? "Update your pitch or link." : "Tell people what you do."}</p>
      <div class="field"><label for="pitch">Pitch</label><textarea class="textarea" id="pitch" maxlength="160" style="min-height:84px" placeholder="Gno realms, tests and docs">${esc(me?.pitch)}</textarea><div class="count"><span id="pc">0</span>/160</div></div>
      <div class="field" style="margin-top:10px"><label for="blinkin">Link (optional)</label><input class="input" id="blinkin" maxlength="200" placeholder="https://github.com/you" value="${esc(me?.link)}"></div>
      <span class="err" id="berr"></span>
      <button class="btn gold" id="bjoin" type="submit" style="width:100%;margin-top:14px">${me ? "Update entry" : "Join Builders"}</button>
      ${me ? `<button class="btn ghost" id="bleave" type="button" style="width:100%;margin-top:8px">Leave the list</button>` : ""}
    </form>${about}`;

  const pitch = $("#pitch");
  const count = () => ($("#pc").textContent = pitch.value.trim().length);
  pitch.addEventListener("input", count);
  count();

  $("#bj").onsubmit = async (e) => {
    e.preventDefault();
    const p = pitch.value.trim();
    const l = $("#blinkin").value.trim();
    const err = $("#berr");
    err.textContent = "";
    if (!p || p.length > 160) return (err.textContent = "Write a pitch of 1 to 160 characters.");
    if (/[\u0000-\u001F\u007F]/.test(p)) return (err.textContent = "Remove hidden control characters.");
    if (l && (!LINK_RE.test(l) || l.length > 200)) return (err.textContent = "Use a link that starts with https:// and has no spaces.");
    const b = $("#bjoin");
    busy(b, true);
    const seen = async () => (await api.builders(0)).items.some((x) => x.address === wallet.address && x.pitch === p && x.link === l);
    const ok = await call("Join", [p, l], 0, seen, BUILDERS);
    busy(b, false);
    if (!ok) return;
    toast(me ? "Entry updated." : "You are on the list.");
    await refreshAfter(() => api.builders(0), (pg) => pg.items.some((x) => x.address === wallet.address && x.pitch === p));
    buildersView();
  };
  const leave = $("#bleave");
  if (leave) {
    leave.onclick = async () => {
      if (!confirm("Leave the Builders list? Your Gild record stays.")) return;
      busy(leave, true);
      const seen = async () => !(await api.builders(0)).items.some((x) => x.address === wallet.address);
      const ok = await call("Leave", [], 0, seen, BUILDERS);
      busy(leave, false);
      if (!ok) return;
      toast("You left the list.");
      await refreshAfter(() => api.builders(0), (pg) => !pg.items.some((x) => x.address === wallet.address));
      buildersView();
    };
  }
}

async function meView() {
  if (wallet.address) return profileView(wallet.address);
  view.innerHTML = `<div class="empty"><h2>Connect to see your tasks</h2><p>Your posted tasks, taken tasks and earnings.</p><button class="btn" id="c">Connect wallet</button></div>`;
  $("#c").onclick = connect;
}

// ---------- router ----------

function route() {
  const h = location.hash.replace(/^#\/?/, "");
  const [page, arg] = h.split("/");
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === (page || "board")));
  window.scrollTo(0, 0);
  if (page === "task" && /^\d{1,15}$/.test(arg || "")) {
    document.title = `Gild — Task #${arg}`;
    return taskView(arg);
  }
  if (page === "post") { document.title = "Gild — Post a task"; return postView(); }
  if (page === "u") { document.title = "Gild — Builder"; return profileView(decodeURIComponent(arg || "")); }
  if (page === "me") { document.title = "Gild — My tasks"; return meView(); }
  if (page === "builders") { document.title = "Gild — Builders"; return buildersView(); }
  document.title = "Gild — Find work";
  return boardView();
}

async function init() {
  $("#realm-link").href = GNOWEB;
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
