<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/gild-lockup-dark.svg">
  <img src="brand/gild-lockup.svg" alt="Gild" width="260">
</picture>

### Post work. Pay on proof.

A paid task board on Gno.land. The reward is locked before work starts,<br>
paid on approval, and paid automatically if the poster goes silent.

[![Gno.land](https://img.shields.io/badge/Gno.land-Onyx_testnet-B8913A?style=flat-square)](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0)
[![Gno](https://img.shields.io/badge/gno-0.9-0B0B0C?style=flat-square)](https://docs.gno.land)
[![Tests](https://img.shields.io/badge/tests-42_passing-1F7A4D?style=flat-square)](#testing)
[![Wallet](https://img.shields.io/badge/wallet-Adena-6B6B70?style=flat-square)](https://adena.app)
[![Fee](https://img.shields.io/badge/platform_fee-0%25-1F7A4D?style=flat-square)](#why-gild)
[![License](https://img.shields.io/badge/license-MIT-0B0B0C?style=flat-square)](LICENSE)

[**Open the app**](https://gildboard.vercel.app/app) ·
[Website](https://gildboard.vercel.app) ·
[Docs](https://gildboard.vercel.app/docs) ·
[Live realm](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) ·
[Contract docs](gno/README.md)

</div>

---

## Contents

- [What is Gild](#what-is-gild)
- [The problem](#the-problem)
- [Why Gild](#why-gild)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [The work record](#the-work-record)
- [Get started](#get-started)
- [Deployments](#deployments)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Security](#security)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## What is Gild

Gild is a task board where the money is real from the first minute.

A **poster** describes a small job and locks the reward in a Gno realm. One
**doer** takes it, does the work, and sends a link. The poster approves, and
the realm pays the doer in the same transaction. Every payout is written to a
public **work record** that other realms can read and trust.

There is no company in the middle. Gild never holds the money, takes no fee,
and cannot change the rules for a task once it is posted.

## The problem

Small paid work runs on trust that nobody has yet.

- **Doers do the work first and hope to get paid.** Invoices get ignored.
  Payment is late, partial, or never.
- **Posters pay first and hope the work arrives.** Or they wait for a platform
  to referee, and pay it 10–20% for the privilege.
- **Reputation is locked in.** Ratings live on one platform, can be gamed, and
  cannot be used anywhere else.

For open source bounties, community tasks and small freelance jobs, the
amounts are too small for lawyers and too important to leave to luck.

## Why Gild

| Risk | What Gild does |
| --- | --- |
| The poster never pays | The reward is locked **before** work starts. Once work is sent, the poster **cannot cancel**. If they stay silent for 7 days, the doer claims the reward. |
| The doer never delivers | The poster gets a **full refund** if nobody takes the task, or if no work arrives by the deadline. |
| Endless revisions | The poster can ask for changes **once**. Then they approve, or the 7-day clock decides. |
| Two people grab the same task | **One doer per task.** Taking it locks it to you. You can give it back if you change your mind. |
| Fake reputation | Every payout adds to an **on-chain work record**. It cannot be bought, edited, or deleted. |
| Platform fees | **0%.** You pay only the normal Gno.land network fee. |

## How it works

```mermaid
stateDiagram-v2
    [*] --> Open: Post (reward locked)
    Open --> Taken: Take
    Open --> Refunded: Cancel
    Taken --> Open: Release (doer gives it back)
    Taken --> InReview: Submit work link
    Taken --> Refunded: Cancel (deadline passed, no work)
    InReview --> Taken: RequestChanges (once)
    InReview --> Paid: Approve
    InReview --> Paid: ClaimAfterSilence (7 days)
    Paid --> [*]
    Refunded --> [*]
```

1. **Post.** The poster writes the task, what "done" means, a deadline, and a
   reward of 1 GNOT or more. The reward moves into the realm.
2. **Take.** One doer takes the task. Nobody else can take it now.
3. **Send work.** The doer sends a link to the result. A 7-day review clock
   starts.
4. **Get paid.** The poster approves and the realm pays the doer. If the poster
   stays silent for 7 days, the doer claims the reward.

A complete happy path, as it runs on chain:

```mermaid
sequenceDiagram
    autonumber
    actor P as Poster
    actor D as Doer
    participant G as gild realm
    participant R as rep (work records)

    P->>G: Post(title, details, done, category, deadline) + reward
    Note over G: Reward held by the realm
    D->>G: Take(id)
    D->>G: Submit(id, https://…)
    Note over G: 7-day review clock starts
    P->>G: Approve(id)
    G->>R: Add(record for doer and poster)
    G-->>D: Reward paid in full
```

The full rule table, with every condition, is in
[`gno/README.md`](gno/README.md#money-rules).

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        A["Gild web app<br/>(static, no backend)"]
        W["Adena wallet"]
    end

    subgraph Onyx["Gno.land · Onyx testnet"]
        G["r/…/gild/v0<br/>board, escrow, payouts"]
        R["p/…/rep/v0<br/>work-record book"]
        B["r/…/builders/v1<br/>builder profiles gated by work"]
        GW["gnoweb pages"]
    end

    A -- "reads: vm/qeval JSON" --> G
    A -- "asks to sign" --> W
    W -- "MsgCall: Post, Take, Submit, Approve…" --> G
    G -- "writes records" --> R
    B -- "HasCompleted, Completed, Earned" --> G
    G -- "Render" --> GW
    B -- "Render" --> GW
```

- **The realm is the backend.** All state and all money live in
  `gild/v0`. The web app is static HTML and JavaScript on Vercel.
- **Reads** use public RPC queries (`vm/qeval`) against JSON functions such as
  `TasksJSON` and `ProfileJSON`. Every number on screen comes from the chain.
- **Writes** go through Adena as `MsgCall` transactions. After each action, the
  app watches the chain until the change appears, so the page is never stale.
- **gnoweb works too.** The realm renders the board, task pages and profiles
  directly on gno.land, and every action can be called with `gnokey`.

## The work record

Each payout adds to a public record per address: tasks done, GNOT earned,
tasks paid out as a poster, GNOT spent, and the latest jobs. It lives in a
separate package, `rep/v0`, that holds no coins and can be reused.

Any realm can trust it with one call:

```go
import "gno.land/r/<namespace>/gild/v0"

if gild.HasCompleted(caller, 3) {
    // a trusted contributor: give them a role, a grant, or a vote
}
```

**Gild Builders** ([`builders/v1`](gno/r/thesithunyein/builders/v1)) shows
this in practice: a directory of builder profiles (name, headline, bio,
skills, links, open to work) that only people with paid Gild work can join.
Each builder edits their own profile and nobody else can. The first version,
[`builders/v0`](gno/r/thesithunyein/builders/v0), is still live. It asks the Gild realm directly when you join and every time the page
renders, so the stats are always live. No oracle, no admin list, no copying.
People who only posted and paid, but never did the work, cannot join.

## Get started

### Use the app

You need [Adena](https://adena.app) in Chrome, Brave or Edge, and test GNOT
from the [faucet](https://faucet.gno.land).

| As a poster | As a doer |
| --- | --- |
| 1. Open the [app](https://gildboard.vercel.app/app) and **Connect wallet**. Gild adds and switches Adena to Onyx for you. | 1. Open a task on the board and click **Take this task**. |
| 2. Click **Post a task**. Fill in the title, details and what "done" means. A live preview shows the card. | 2. Do the work. Paste a link that starts with `https://` and click **Send work**. |
| 3. Pick a reward and a deadline, then **Lock reward and post**. | 3. Get paid on approval, or click **Claim reward** after 7 days of silence. |
| 4. When work arrives: **Approve and pay**, or ask for changes once. | 4. See your record under **My tasks**. |

### Use it from the command line

```bash
R=gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0
NET="-gas-fee 1000000ugnot -gas-wanted 20000000 -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443"

# Read the board
gnokey query vm/qeval -data "$R.TasksJSON(\"open\", 0, 20)" -remote https://rpc.onyx.testnets.gno.land:443

# Take task 3 and send work
gnokey maketx call -pkgpath $R -func Take   -args 3 $NET mykey
gnokey maketx call -pkgpath $R -func Submit -args 3 -args "https://github.com/you/repo/pull/1" $NET mykey
```

More examples, including `Post`, are in [`gno/README.md`](gno/README.md#use-it-from-the-command-line).

### Deploy your own

```bash
KEY=mykey ADDR=g1yourAddress ./gno/deploy.sh                        # macOS / Linux
.\gno\deploy.ps1 -Key mykey -Addr g1yourAddress                      # Windows
```

Custom namespaces are not open yet, so the scripts publish under your address
(`gno.land/r/g1…/gild/v0`). They rewrite the namespace, leave tests out, and
upload in import order. To point the web app at your deployment, change
`OWNER` in [`web/app/app.js`](web/app/app.js).

## Deployments

| Part | Path | Status |
| --- | --- | --- |
| Board realm | [`gno.land/r/g1jw2…vpe6/gild/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) | ✅ Live on Onyx |
| Work records | [`gno.land/p/g1jw2…vpe6/rep/v0`](https://onyx.testnets.gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) | ✅ Live on Onyx |
| Builders realm | [`gno.land/r/g1jw2…vpe6/builders/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v0) | ✅ Live on Onyx |
| Profiles realm | [`gno.land/r/g1jw2…vpe6/builders/v1`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v1) | ⏳ Deployed, waiting for package approval |
| Web app | [gildboard.vercel.app](https://gildboard.vercel.app/app) | ✅ Live on Vercel |

**On chain so far.** The full flow has been run end to end on Onyx:

| Task | Flow | Result |
| --- | --- | --- |
| [#1](https://gildboard.vercel.app/app#/task/1) Test run: confirm Gild pays on approval | Post, take, send work, approve, from `gnokey` | 5 GNOT paid |
| [#2](https://gildboard.vercel.app/app#/task/2) Try Gild: take this task and send a link | Take and send work from the **Adena wallet in the web app**, approve from `gnokey` | 2 GNOT paid |

Both are labelled as tests. On top of those, six real tasks (#3–#8: translation,
docs, testing, code, design, review; 65 GNOT locked) were posted from the
project wallet **through Adena in the web app**, and the first builder joined
[Builders](https://gildboard.vercel.app/app#/builders) the same way.

Every action has now run on chain from a real browser wallet: connect, post,
take, send work, get paid, and join Builders.

## Project structure

```
gild/
├── README.md                     you are here
├── LICENSE                       MIT
├── SECURITY.md                   how to report a vulnerability
├── CONTRIBUTING.md               how to propose changes
├── CODE_OF_CONDUCT.md            how we treat each other
├── .github/ISSUE_TEMPLATE/       bug report and feature request forms
├── brand/                        logo files (mark, lockup, app icon)
├── gno/                          everything that runs on chain
│   ├── README.md                 rules, read API, deploy and CLI guide
│   ├── test.sh                   runs all tests against a gno checkout
│   ├── deploy.sh                 deploy script (macOS / Linux)
│   ├── deploy.ps1                deploy script (Windows)
│   ├── p/thesithunyein/rep/v0/
│   │   ├── rep.gno               work-record book: Add, Profile, HasCompleted
│   │   └── rep_test.gno
│   └── r/thesithunyein/
│       ├── gild/v0/
│       │   ├── gild.gno          tasks, escrow and every money rule
│       │   ├── read.gno          JSON reads and gnoweb Render
│       │   ├── text.gno          input checks and link validation
│       │   ├── errors.gno        one message per failure
│       │   └── gild_test.gno
│       ├── builders/v0/
│       │   ├── builders.gno      first directory: pitch + link
│       │   └── builders_test.gno
│       └── builders/v1/
│           ├── builders.gno      builder profiles gated by Gild work records
│           └── builders_test.gno
└── web/                          static site on Vercel
    ├── index.html                landing page
    ├── hero3d.js                 3D hero (three.js)
    ├── docs/index.html           user docs
    ├── app/
    │   ├── index.html            app shell
    │   ├── app.js                board, task, post, profile, wallet
    │   └── app.css
    ├── favicon.svg
    └── vercel.json
```

## Testing

42 tests across the three parts. They cover every money path (approval,
auto-pay after silence, change requests, give-back, refunds) and each rule
that blocks the wrong caller or the wrong time. They pass on both gno
`master` and `chain/mainnet`, the release the Onyx testnet runs.

```bash
GNOROOT=/path/to/gno GNO=/path/to/gno ./gno/test.sh -v
```

| Part | Tests | Covers |
| --- | --- | --- |
| `rep/v0` | 7 | adding records, totals, recent-jobs limit, invalid input |
| `gild/v0` | 32 | every action, every guard, payouts, refunds, reads, rendering, escaping |
| `builders/v0` | 3 | join needs paid work, posters cannot join, live stats, update, leave |
| `builders/v1` | 3 | profiles need paid work, every field validated, only the owner can edit, gnoweb profile pages |

## Security

The contract is built to the [Gno security guidance](https://docs.gno.land):

- **Payment calls are user-only.** `Post` reads the sent coins with
  `unsafe.OriginSend()`, so it accepts only direct user calls
  (`cur.Previous().IsUserCall()`). Calls routed through another realm, or
  `maketx run`, are rejected.
- **Exact payment.** `Post` accepts exactly one `ugnot` coin, within a fixed
  range. Anything else is rejected.
- **State before money.** Every payout and refund updates state first, then
  sends coins. No caller-supplied code ever runs.
- **No leaked pointers.** Exported reads return strings and numbers, never
  internal state.
- **Clean input, safe output.** Text is length-checked and control characters
  are rejected. Output is escaped for both JSON and markdown. Links must be
  `https://` with no spaces or markdown characters.
- **No admin keys.** There is no owner function, no pause, and no way to move
  locked rewards outside the rules above.

The web app has no server and stores nothing. It only asks Adena to sign
transactions you confirm.

Found a problem? Please follow [SECURITY.md](SECURITY.md). Do not open a
public issue for a vulnerability.

> Gild runs on the Onyx **testnet**. Test GNOT has no real value. The testnet
> may be reset at any time.

## Roadmap

- [x] Board realm with escrow, auto-pay, change requests, give-back and refunds
- [x] Reusable work-record package
- [x] Web app with Adena: post, take, send work, approve, claim, cancel
- [x] gnoweb pages for the board, tasks and profiles
- [x] Builders: a directory gated by Gild work records (live on Onyx)
- [x] Builders page in the web app, with a join button
- [x] Builder profiles: name, bio, skills, links, open to work, edited only by their owner
- [x] Builders search, skill filter and sorting
- [ ] Search and category filters on the board
- [ ] Mainnet deployment when transfers open
- [ ] More realms built on the work record: grants, bounty programs, gated chats

## Contributing

Bug reports, ideas and pull requests are welcome. Please read
[CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md) first.

## License

[MIT](LICENSE) © 2026 Sithu Nyein.

Code deployed to the Gno.land network is also subject to the Gno.land Network
Interaction Terms and the Gno Network License.

<div align="center">
<br>
<sub>Built on <a href="https://gno.land">Gno.land</a> for the Gnome Tavern Hackathon by <a href="https://github.com/thesithunyein">Sithu Nyein</a>.</sub>
</div>
