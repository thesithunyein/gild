<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/gild-lockup-dark.svg">
  <img src="brand/gild-lockup.svg" alt="Gild" width="260">
</picture>

### Portable proof of paid work for Gno builders.

Every paid job on Gild becomes a public record that any Gno realm can trust with one call.<br>
Underneath is a fair escrow: the reward is locked before work starts and released on approval,<br>
claimable by the doer after 7 days of silence, or split by an arbiter if the work is disputed.

[![Gno.land](https://img.shields.io/badge/Gno.land-live_on_mainnet-1F7A4D?style=flat-square)](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2)
[![gno tests](https://github.com/thesithunyein/gild/actions/workflows/gno-test.yml/badge.svg)](https://github.com/thesithunyein/gild/actions/workflows/gno-test.yml)
[![Gno](https://img.shields.io/badge/gno-0.9-0B0B0C?style=flat-square)](https://docs.gno.land)
[![Tests](https://img.shields.io/badge/tests-129_passing-1F7A4D?style=flat-square)](#testing)
[![Wallet](https://img.shields.io/badge/wallet-Adena-6B6B70?style=flat-square)](https://adena.app)
[![Fee](https://img.shields.io/badge/platform_fee-0%25-1F7A4D?style=flat-square)](#why-gild)
[![License](https://img.shields.io/badge/license-MIT-0B0B0C?style=flat-square)](LICENSE)

[**Open the app**](https://gild.bar/app) ·
[**Demo video**](https://youtu.be/LnzawwhzisA) ·
[Try it without a wallet](https://gild.bar/app#/practice) ·
[Website](https://gild.bar) ·
[Docs](https://gild.bar/docs) ·
[Live realm on mainnet](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2) ·
[Pitch deck (PDF)](brand/gild-pitch-deck.pdf) ·
[Contract docs](gno/README.md)

</div>

<p align="center">
  <a href="https://gild.bar"><img src="brand/screenshot-home.png" alt="The Gild home page: Post work. Pay on proof., with a gold 3D Gild mark" width="900"></a>
</p>

---

## Contents

- [Hackathon checklist](#hackathon-checklist)
- [For reviewers: check every claim](#for-reviewers-check-every-claim)
- [What is Gild](#what-is-gild)
- [At a glance](#at-a-glance)
- [The problem](#the-problem)
- [Why Gild](#why-gild)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [The work record](#the-work-record)
- [Gated tasks and direct offers](#gated-tasks-and-direct-offers)
- [Get started](#get-started)
- [Use Gild from an AI agent](#use-gild-from-an-ai-agent)
- [Deployments](#deployments)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Security](#security)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Hackathon checklist

Gild is an entry in the [Gnome Tavern Hackathon](https://dorahacks.io/hackathon/gnome-tavern/detail). Every requirement, with proof:

| Requirement | Where to check it |
| --- | --- |
| Mainnet deployment (`gnoland-1`) | Board [`gild/v2`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2), directory [`builders/v3`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v3), grants [`grants/v0`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/grants/v0), package [`rep/v0`](https://gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0). All four are enabled; the board has real bounties with GNOT locked, and the grants pool is funded. Web app: [gild.bar](https://gild.bar/app), which opens on mainnet. The same code, plus earlier versions, also runs on the Onyx testnet ([deployments](#deployments)). |
| Public code repository | This repo: [github.com/thesithunyein/gild](https://github.com/thesithunyein/gild), MIT license |
| A real Gno component | 7 realms and 1 package written in Gno: escrow, payouts, refunds, disputes with optional arbiters, a work record that is harder to fake, gated tasks, direct offers, builder profiles, and builder grants gated on the record. Source in [`gno/`](gno), readable on gnoweb via `$source` |
| README explaining what it does and how to use it | This file, plus contract docs in [`gno/README.md`](gno/README.md) and user docs at [gild.bar/docs](https://gild.bar/docs) |
| Demo video | [youtu.be/LnzawwhzisA](https://youtu.be/LnzawwhzisA), about 1:40, recorded on mainnet. A short pitch deck is in [`brand/gild-pitch-deck.pdf`](brand/gild-pitch-deck.pdf) |
| Short description | Portable proof of paid work for Gno builders. Every paid job becomes a public record other realms trust with one call (`gild.HasVerified`). Underneath is a fair escrow: the reward is locked before work starts, released on approval, claimable by the doer after 7 days of silence, or split by an arbiter if the work is disputed. |
| Name rule (no "Gno" prefix, no implied official link) | The project is called **Gild**. It is independent and not run or endorsed by Gno.land. |
| Tests | 129 tests. CI runs them on gno `master` on every push, for both the testnet and mainnet builds. Run `./gno/test.sh` (see [Testing](#testing)) |

## For reviewers: check every claim

Each claim below points to the code that does it, the test that proves it, and
where to see it live. Line numbers are for `main` at submission time.

**In five minutes**

1. Open the [mainnet board](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2): open tasks and locked GNOT, read live from the chain.
2. Open the [mainnet Grants realm](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/grants/v0): it imports the board and calls `gild.HasVerified`.
3. Read [`gild.gno`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno): about 700 lines, one function per action.
4. Run the tests: `GNOROOT=/path/to/gno bash gno/test.sh -v`. CI runs the same script on every push.
   To check the count without running anything: `grep -r "^func Test" gno --include=*_test.gno | wc -l` prints 129.
   The per-package split is in [Testing](#testing).
5. Open the app on mainnet at [gild.bar/app?net=mainnet](https://gild.bar/app?net=mainnet#/) (task #4: [`?net=mainnet#/t2/4`](https://gild.bar/app?net=mainnet#/t2/4)). Try the full flow with no wallet in [practice mode](https://gild.bar/app?net=mainnet#/practice), or watch the [demo video](https://youtu.be/LnzawwhzisA).

| Claim | Code | Tests (in [`gno/r/thesithunyein/gild/v2/gild_test.gno`](gno/r/thesithunyein/gild/v2/gild_test.gno)) |
| --- | --- | --- |
| The reward is locked when the task is posted | [`Post`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L181) | `TestPostLocksReward`, `TestPostRejects` |
| Funding a reward (`Post`) must be a direct user call, not a call from another realm | [`Post`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L181) | `TestPostRejectsCallsFromOtherRealms` |
| One doer at a time; gated tasks and direct offers | [`Take`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L255) | `TestTakeRules`, `TestGatedTaskNeedsRecord`, `TestDirectOfferOnlyForInvitee` |
| Paid in full on approval | [`Approve`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L330) | `TestApproveFlowPaysDoer` |
| The poster can ask for changes once per assignment (giving the task back resets it) | [`RequestChanges`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L344) | `TestRequestChangesOnlyOnce`, `TestRequestChangesGivesDoerTime` |
| A silent poster can't hold the money: the claim opens after 7 days while the work is still in review (see the timing limit below) | [`ClaimAfterSilence`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L370) | `TestClaimAfterSilence` |
| Refunds: cancel while open, or after the deadline if no work arrived (including after a change request, if no new version arrives) | [`Cancel`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L466) | `TestCancelOpenTaskRefunds`, `TestCancelTakenTaskOnlyAfterDeadline`, `TestCannotCancelAfterWorkIsSent`, `TestRequestChangesGivesDoerTime` (no early refund after a change request) |
| A named arbiter decides a dispute | [`Dispute`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L396), [`Resolve`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L429) | `TestArbiterResolveSplit`, `TestArbiterResolveFullPayCounts`, `TestArbiterResolveFullRefund` |
| With no arbiter, a dispute splits 50/50, only after a change request and a new version | [`Dispute`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L396) | `TestDisputeNoArbiterNeedsChangesFirst`, `TestDisputeNoArbiterSplitsAfterChanges` |
| A silent arbiter can't freeze funds: from day 14 either party can call for a 50/50 split (the arbiter can still decide until someone does) | [`SettleStale`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L448) | `TestSettleStaleAfterArbiterWindow` |
| The split formula can't overflow at the largest reward (the test checks the same formula `settle` uses) | [`settle`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L558) | `TestSplitMathHasNoOverflow` |
| Verified counts qualifying full payouts (5 GNOT or more) from distinct poster addresses. A poster the doer had already paid is skipped; an earlier qualifying credit stays counted | [`Verified`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L501), [`verify`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/gild/v2/gild.gno#L584) | `TestVerifiedSkipsSmallRewards`, `TestVerifiedSkipsReciprocalPairs`, `TestGatedTaskNeedsRecord` (distinct posters) |
| Another realm trusts the record with one call | [`grants.gno` `Claim`](https://github.com/thesithunyein/gild/blob/main/gno/r/thesithunyein/grants/v0/grants.gno#L107) | `TestClaimNeedsTwoVerifiedPosters`, `TestDailyLimit` (in `grants_test.gno`) |
| Locked totals stay consistent across approval, refund and open tasks; the settlement tests check the balances that move | whole file | `TestTotalsAcrossFlows` and the settlement tests above |

**Mainnet deployment transactions** (`gnoland-1`, December 14, 2026, deployer `g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6`, the same key as on testnet):

| Package | Block | Transaction hash |
| --- | --- | --- |
| `p/…/rep/v0` | 2269895 | `xbH7N0IXy0xqynZGMu9tSLViK2mFqLPYXTHwEM3w7eg=` |
| `r/…/gild/v2` | 2269903 | `HDHlC3LYYTX6lpIe3/ZLT65jr8UoVLNSQSClnMG3E3U=` |
| `r/…/grants/v0` | 2269909 | `pb7UfvTrg9L/z/gOmo38WaSBcM5HzsX3hO3g/yxMyWo=` |
| `r/…/builders/v3` | 2269913 | `3mQ8LP1rxBEyyzfpNN9k+/4qGywLomCQWekCyKDt1FM=` |

**Known limits** (stated plainly, so nothing here is a surprise):

- **Verified is not identity, and 5 GNOT is a transfer, not a fee.** Someone
  who controls several funded wallets can still build a record by paying
  themselves; the money moves between their own wallets. Verified raises the
  bar, it does not prove a person. That is why grants are small, once per
  address and capped per day.
- **Claim promptly after day 7.** `Dispute` closes when the 7-day review window
  ends, but in the deployed `gild/v2`, `RequestChanges` does not. A poster who
  stayed silent can still use their one change request after day 7 if the doer
  has not claimed yet. The task then goes back to the doer for at least 3 more
  days, and if no new version arrives the poster can cancel. The app tells the
  doer to claim as soon as the window ends. The fix (the same cutoff as
  `Dispute`) is planned for the next board version; mainnet paths are
  permanent, so the live `gild/v2` keeps this behavior.
- **Arbiters are trusted for their own disputes.** The poster names one when
  posting, and the doer sees who it is before taking the task.
- **The mainnet record starts fresh.** Work done on testnet does not count on
  mainnet. The mainnet board's gnoweb page still links to `builders/v2` and the
  earlier boards (`gild/v1`, `gild/v0`), which exist only on testnet; use
  [`builders/v3`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v3).
  Its "Open in the app" links open the v2 task on mainnet. Small signpost
  realms at those three paths ([`gno/mainnet/redirects`](gno/mainnet/redirects))
  were deployed on December 15 and show "Not Yet Enabled" until a package
  approver enables them. The page's "Earlier boards: v1" link is malformed
  Markdown in the deployed render and shows as text.
- **AI agents sign on testnet only for now,** because gnomcp writes only to dev
  and testnet chains. On mainnet, agents can read the board.
- **No outside audit yet.** One of the open mainnet bounties pays for a review
  of the escrow realm.

## What is Gild

Gild turns paid work into **portable proof**. When someone is paid for a job on
Gild, the payout is written to a public work record. Any Gno realm can read it
and trust it with one call, with no oracle, no admin list and no screenshots.
Two realms already do: the [Builders directory](gno/r/thesithunyein/builders/v3)
only accepts people with paid work, and [Grants](gno/r/thesithunyein/grants/v0)
pays builders the record vouches for.

The record is only worth something if the payments behind it are real and fair,
so the first app is an escrow task board where the money is locked from the
first minute.

A **poster** describes a small job and locks the reward in a Gno realm. One
**doer** takes it, does the work, and sends a link. The poster approves, and
the realm pays the doer in the same transaction. If the work is not what was
asked, the poster can **dispute** it: an **arbiter** named at posting decides
the split, or with no arbiter the reward is split 50/50 after one round of
changes. Every full payout is written to a public **work record** that other realms
can read.

There is no company in the middle. Gild never holds the money, takes no fee,
and cannot change the rules for a task once it is posted.

## At a glance

Plain facts you can check:

- **Live on Gno.land mainnet:** the board (`gild/v2`), the Builders directory
  (`builders/v3`), Grants (`grants/v0`) and the `rep` package, with real
  bounties on the board. The same code, plus the earlier versions, also runs on
  the Onyx testnet. Every file is readable on gnoweb (`$source`), and every
  page renders there too.
- **129 tests**, run by CI on gno `master` on every push, for both the testnet
  and mainnet builds. They cover each payout, refund and split path and the
  guards on who can call what, and when.
- **No admin key.** No owner function, no pause, no upgrade path, no fee.
  Locked rewards move only under the rules in the code.
- **A real web app** that reads the chain and signs with Adena: post, take,
  send work, approve, claim, cancel, profiles, hiring. No backend.
- **Disputes without a company in the middle.** A poster can name an arbiter
  when posting. If the work is disputed, the arbiter picks the doer's share
  (0–100%). With no arbiter, a dispute after one round of changes splits the
  reward 50/50. An absent arbiter cannot lock the money: after 14 days either
  side can split it. Every dispute shows on both public profiles.
- **A work record other realms already use.** `HasVerified(addr, n)` is one
  call. [Grants](gno/r/thesithunyein/grants/v0) pays builders on it. It counts distinct posters whose full payout was at least 5 GNOT. A poster
  is skipped if the doer had already paid that poster, so trading payments
  back and forth with one other wallet does not add up.
  The board uses it for experience-gated tasks.
- **Try before you connect.** [Practice mode](https://gild.bar/app#/practice)
  plays a whole task without a wallet, including a dispute settled by an
  arbiter.
- **Built for AI agents too.** Through [gnomcp](https://github.com/gnoverse/gno-mcp),
  an agent can find tasks, take them, send work, approve and dispute, inside a
  session limited to the Gild board. See [AGENTS.md](AGENTS.md).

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
| The poster never pays | The reward is locked **before** work starts. While work is in review, the poster **cannot cancel**. If they stay silent for 7 days, the doer can claim the reward with `ClaimAfterSilence` (claim promptly; see [Known limits](#for-reviewers-check-every-claim)). |
| The doer never delivers | The poster gets a **full refund** if nobody takes the task, or if no work arrives by the deadline. |
| The doer sends junk | The poster can **dispute** before the 7 days end. An **arbiter** named at posting decides the doer's share, 0–100%. With no arbiter, the poster asks for changes once first; a dispute on the next version splits the reward **50/50**, so a bad-faith dispute costs the poster half the reward. |
| Endless revisions | The poster can ask for changes **once**. Then they approve or dispute, or after 7 days of silence the doer can claim. |
| Two people grab the same task | **One doer per task.** Taking it locks it to you. You can give it back if you change your mind. |
| Fake reputation | Every full payout adds to an **on-chain work record** that nobody can edit or delete. Gates use **Verified**: distinct posters whose full payout was at least 5 GNOT, skipping a poster the doer had already paid. Faking it takes several funded wallets, not one. That raises the bar for fake history; it is not proof of identity. |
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
    InReview --> Disputed: Dispute (arbiter named)
    InReview --> Split: Dispute (no arbiter, after changes)
    Disputed --> Paid: Resolve 100%
    Disputed --> Refunded: Resolve 0%
    Disputed --> Split: Resolve 1–99%, or SettleStale after 14 days
    Paid --> [*]
    Refunded --> [*]
    Split --> [*]
```

1. **Post.** The poster writes the task, what "done" means, a deadline, and a
   reward of 1 GNOT or more. The reward moves into the realm.
2. **Take.** One doer takes the task. Nobody else can take it now. Posters can
   limit who may take it: [proven builders only, or one person](#gated-tasks-and-direct-offers).
3. **Send work.** The doer sends a link to the result. A 7-day review clock
   starts.
4. **Get paid.** The poster approves and the realm pays the doer. If the poster
   stays silent for 7 days, the doer claims the reward.
5. **Or dispute.** If the work is not what was asked, the poster disputes it
   before the 7 days end. The arbiter decides the split, or with no arbiter
   (and after one round of changes) the reward is split 50/50.

A complete happy path, as it runs on chain:

```mermaid
sequenceDiagram
    autonumber
    actor P as Poster
    actor D as Doer
    participant G as gild realm
    participant R as rep (work records)

    P->>G: Post(title, details, done, category, deadline, minDone, invite, arbiter) + reward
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

    subgraph Onyx["Gno.land · mainnet (gnoland-1) and Onyx testnet"]
        G0["r/…/gild/v0<br/>first board"]
        G["r/…/gild/v2<br/>board, escrow, payouts, disputes,<br/>gated tasks, direct offers"]
        G1["r/…/gild/v1<br/>earlier board"]
        R["p/…/rep/v0<br/>work-record book"]
        B["r/…/builders/v3<br/>builder profiles gated by work"]
        GR["r/…/grants/v0<br/>builder grants gated by Verified"]
        GW["gnoweb pages"]
    end

    A -- "reads: vm/qeval JSON" --> G
    A -- "asks to sign" --> W
    W -- "MsgCall: Post, Take, Submit, Approve…" --> G
    G -- "writes records" --> R
    G -- "reads past work" --> G1
    G1 -- "reads past work" --> G0
    B -- "HasCompleted, Completed, Earned" --> G
    GR -- "HasVerified, Verified" --> G
    G -- "Render" --> GW
    B -- "Render" --> GW
```

- **The realm is the backend.** All state and all money live in the board
  realms. New tasks go to `gild/v2`; tasks on `gild/v1` and `gild/v0` keep
  running there.
  The web app is static HTML and JavaScript on Vercel.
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

Any realm can use it with one call:

```go
import "gno.land/r/<namespace>/gild/v2"

if gild.HasVerified(caller, 3) {
    // paid by 3 different posters: give them a role, a grant, or a vote
}
```

Two counts, for two jobs:

| Function | Counts | Use it for |
| --- | --- | --- |
| `Completed`, `HasCompleted` | every paid task on every board (v0, v1, v2) | showing history |
| `Verified`, `HasVerified` | distinct posters on v2 whose full payout was at least 5 GNOT, skipping a poster the doer had already paid | gating anything valuable |

`Completed` is easy to inflate with a second wallet that posts and approves
its own tasks. `Verified` needs a funded poster wallet per point and skips
direct back-and-forth payments between two addresses. Several wallets can still
build it, so it raises the bar; it is not proof of identity.

The record also shows each address's **disputes**: raised as a poster,
received as a doer, and decided as an arbiter. People who dispute a lot, or
whose work is often disputed, are easy to spot before you work with them.

**Gild Builders** ([`builders/v3`](gno/r/thesithunyein/builders/v3)) shows
this in practice: a directory of builder profiles (name, headline, bio,
skills, links, open to work) that only people with paid Gild work can join.
Each builder edits their own profile and nobody else can. It asks the Gild
realm directly when you join and every time the page renders, so the stats
are always live. No oracle, no admin list, no copying. People who only posted
and paid, but never did the work, cannot join. Earlier versions
([`v0`](gno/r/thesithunyein/builders/v0), [`v1`](gno/r/thesithunyein/builders/v1),
[`v2`](gno/r/thesithunyein/builders/v2)) stay live. v3 reads the record from
`gild/v2`, which counts paid work on every board.

**Gild Grants** ([`grants/v0`](gno/r/thesithunyein/grants/v0)) is the second
app on the record, and it moves money. Anyone can add GNOT to a pool. A builder
paid by at least two different posters on Gild claims one 5 GNOT grant, with a
line on what they will build. The realm keeps no list of approved people and
asks no oracle. It imports the board and asks one question:

```go
if !gild.HasVerified(caller, 2) {
    panic("grants: you need paid work from at least 2 different Gild posters")
}
```

Limits, stated plainly: `Verified` raises the cost of a fake record, but a group
of funded wallets can still build one. So grants are small, each address claims
once, and at most 5 grants go out per UTC day. There is no admin key, so nobody
can take the pool out or change those rules. In the app, your profile shows
whether you qualify and lets you claim in one click.

**Work badge.** Every address gets a live badge for a GitHub README or a
website, read from the chain:

```markdown
[![Gild](https://gild.bar/badge/g1youraddress)](https://gild.bar/app#/u/g1youraddress)
```

## Gated tasks and direct offers

Because every payout is on the record, a poster can decide who may take a
task. The contract enforces it in `Take`, so the app cannot be bypassed:

| Who can take it | How | Checked by |
| --- | --- | --- |
| Anyone | default | nothing extra |
| Proven builders | `minDone` = 1 to 100 verified posters (v2) | `HasVerified(caller, minDone)` |
| One person | `invite` = their address | `caller == invite` |

In the app, **Post a task** has a *Who can take it* choice, and every builder
profile has a **Hire** button that opens the form with their address filled
in. Offers show up under *Offers for you* on the invited person's profile.
An escrow board without a work record cannot offer either of these.

## Get started

### Use the app

You need [Adena](https://adena.app) in Chrome, Brave or Edge, and some GNOT.
The app opens on mainnet, where GNOT is real. To try it for free, open
[gild.bar/app?net=testnet](https://gild.bar/app?net=testnet#/) and get test GNOT
from the [faucet](https://faucet.gno.land).

| As a poster | As a doer |
| --- | --- |
| 1. Open the [app](https://gild.bar/app) and **Connect wallet**. Gild adds and switches Adena to the right network for you. | 1. Open a task on the board and click **Take this task**. |
| 2. Click **Post a task**. Fill in the title, details and what "done" means. A live preview shows the card. | 2. Do the work. Paste a link that starts with `https://` and click **Send work**. |
| 3. Pick a reward and a deadline, then **Lock reward and post**. | 3. Get paid on approval, or click **Claim reward** after 7 days of silence. |
| 4. When work arrives: **Approve and pay**, ask for changes once, or **Dispute** it. | 4. See your record under **My work**. |

No wallet yet? [Practice mode](https://gild.bar/app#/practice)
walks through one task from both sides and shows where the money is at every
step.

### Use it from the command line

```bash
R=gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2
# Mainnet. For the testnet use -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443
NET="-gas-fee 1000000ugnot -gas-wanted 20000000 -broadcast -chainid gnoland-1 -remote https://rpc.gno.land:443"

# Read the board
gnokey query vm/qeval -data "$R.TasksJSON(\"open\", 0, 20)" -remote https://rpc.gno.land:443

# Take an open task (ID from the list above) and send work
ID=4
gnokey maketx call -pkgpath $R -func Take   -args $ID $NET mykey
gnokey maketx call -pkgpath $R -func Submit -args $ID -args "https://github.com/you/repo/pull/1" $NET mykey

# On a task posted WITH an arbiter: the poster disputes, the arbiter gives the doer 70%.
# (With no arbiter, the poster must ask for changes first, and a dispute on the
# next version splits 50/50.)
gnokey maketx call -pkgpath $R -func Dispute -args $ID -args "Tests do not pass" $NET posterkey
gnokey maketx call -pkgpath $R -func Resolve -args $ID -args 70 $NET arbiterkey
```

More examples, including `Post`, are in [`gno/README.md`](gno/README.md#use-it-from-the-command-line).

### Deploy your own

```bash
KEY=mykey ADDR=g1yourAddress ./gno/deploy.sh                        # macOS / Linux
.\gno\deploy.ps1 -Key mykey -Addr g1yourAddress                      # Windows

# Mainnet: rep, gild/v2, grants/v0 and builders/v3 only
NETWORK=mainnet KEY=mykey ADDR=g1yourAddress ./gno/deploy.sh
.\gno\deploy.ps1 -Network mainnet -Key mykey -Addr g1yourAddress
```

Custom namespaces are not open yet, so the scripts publish under your address
(`gno.land/r/g1…/gild/v0`). They rewrite the namespace, leave tests out, and
upload in import order. To point the web app at your deployment, change
`OWNER` in [`web/app/app.js`](web/app/app.js). `DEFAULT_NETWORK` there (and in
`web/index.html` and `web/api/badge.js`) picks mainnet or testnet; anyone can
switch with `?net=mainnet` or `?net=testnet`.

## Use Gild from an AI agent

Gild is a plain Gno realm: JSON reads and one function per action. That makes it
easy for AI agents. With [gnomcp](https://github.com/gnoverse/gno-mcp), the MCP
server for gno.land, Claude Code, Cursor or Gemini CLI can use the board for you:

```text
gno_session_propose(profile="onyx",
  allow_paths=["gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2"],
  spend_limit="30000000ugnot", expires_in="1h")
```

You sign that session with your own `gnokey`. The agent can then call Gild and
nothing else, and can spend at most the limit. Then just ask:

- "Show me open code tasks on Gild worth at least 5 GNOT."
- "Take task 7 and send https://github.com/me/repo/pull/3 as the work."
- "I'm the arbiter on task 12. Summarize the dispute and suggest a split."

[AGENTS.md](AGENTS.md) has the setup, every function with its arguments, and the
safety rules agents should follow. A machine-readable summary is at
[gild.bar/llms.txt](https://gild.bar/llms.txt).

## Deployments

### Mainnet (`gnoland-1`)

Gild starts fresh on mainnet: the board (`gild/v2`) is deployed without the
earlier testnet boards, using [`gno/mainnet/gild/v2/legacy.gno`](gno/mainnet/gild/v2/legacy.gno)
in place of the file that imports them. Everything else is the same code that
runs on testnet, and CI tests both builds. Deployed on December 14, 2026
(blocks 2269895 to 2269913); gild.bar opens on mainnet by default.

| Part | Path | Status |
| --- | --- | --- |
| Board realm | [`gno.land/r/g1jw2…vpe6/gild/v2`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2) | ✅ Live on mainnet |
| Builders (profiles) | [`gno.land/r/g1jw2…vpe6/builders/v3`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v3) | ✅ Live on mainnet |
| Grants | [`gno.land/r/g1jw2…vpe6/grants/v0`](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/grants/v0) | ✅ Live on mainnet |
| Work-record package | [`gno.land/p/g1jw2…vpe6/rep/v0`](https://gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) | ✅ Live on mainnet |

### Testnet (Onyx, `onyx-1`)

Open the app on testnet with free test GNOT: [gild.bar/app?net=testnet](https://gild.bar/app?net=testnet#/).

| Part | Path | Status |
| --- | --- | --- |
| Board realm (disputes) | [`gno.land/r/g1jw2…vpe6/gild/v2`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2) | ✅ Live on Onyx |
| Board realm | [`gno.land/r/g1jw2…vpe6/gild/v1`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v1) | ✅ Live on Onyx |
| First board | [`gno.land/r/g1jw2…vpe6/gild/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) | ✅ Live on Onyx |
| Work records | [`gno.land/p/g1jw2…vpe6/rep/v0`](https://onyx.testnets.gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) | ✅ Live on Onyx |
| Builders realm | [`gno.land/r/g1jw2…vpe6/builders/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v0) | ✅ Live on Onyx |
| Grants | [`gno.land/r/g1jw2…vpe6/grants/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/grants/v0) | ✅ Live on Onyx |
| Builders (profiles) | [`gno.land/r/g1jw2…vpe6/builders/v3`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v3) | ✅ Live on Onyx |
| Builders v2 (earlier) | [`gno.land/r/g1jw2…vpe6/builders/v2`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v2) | ✅ Live on Onyx |
| Profiles realm | [`gno.land/r/g1jw2…vpe6/builders/v1`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v1) | ✅ Live |
| Web app | [gild.bar](https://gild.bar/app) | ✅ Live on Vercel |

**On chain so far.** On mainnet, the first four real bounties went up on
December 15, 2026 (translate the README, find a bug, write a guide, review the
escrow realm; 22 GNOT locked), and the grants pool holds 10 GNOT. Before that, the full flow was run
end to end on Onyx:

| Task | Flow | Result |
| --- | --- | --- |
| [#1](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) Test run: confirm Gild pays on approval | Post, take, send work, approve, from `gnokey` | 5 GNOT paid |
| [#2](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) Try Gild: take this task and send a link | Take and send work from the **Adena wallet in the web app**, approve from `gnokey` | 2 GNOT paid |

Both are labelled as tests. On top of those, six real tasks (#3–#8: translation,
docs, testing, code, design, review; 65 GNOT locked) were posted from the
project wallet **through Adena in the web app**, and the first builder joined
[Builders](https://gild.bar/app#/builders) the same way.

Posting, taking, sending work and joining Builders have all run on chain from
a real browser wallet (Adena). Approval and payout in the two labelled tests
ran from `gnokey`.

## Project structure

```
gild/
├── README.md                     you are here
├── AGENTS.md                     how AI agents use Gild through gnomcp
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
│   ├── mainnet/gild/v2/legacy.gno  mainnet build: gild/v2 without the earlier boards
│   ├── p/thesithunyein/rep/v0/
│   │   ├── rep.gno               work-record book: Add, Profile, HasCompleted
│   │   └── rep_test.gno
│   └── r/thesithunyein/
│       ├── gild/v2/
│       │   ├── gild.gno          disputes, arbiters, verified record, all v1 rules
│       │   ├── legacy.gno        counts work from the earlier boards (testnet build)
│       │   ├── read.gno          JSON reads for apps
│       │   ├── render.gno        gnoweb pages
│       │   ├── text.gno          input checks and link validation
│       │   ├── errors.gno        one message per failure
│       │   └── gild_test.gno
│       ├── gild/v1/
│       │   ├── gild.gno          tasks, escrow, money rules, gates and offers
│       │   ├── read.gno          JSON reads for apps
│       │   ├── render.gno        gnoweb pages
│       │   ├── text.gno          input checks and link validation
│       │   ├── errors.gno        one message per failure
│       │   └── gild_test.gno
│       ├── gild/v0/
│       │   ├── gild.gno          first board: tasks, escrow and every money rule
│       │   ├── read.gno          JSON reads and gnoweb Render
│       │   ├── text.gno          input checks and link validation
│       │   ├── errors.gno        one message per failure
│       │   └── gild_test.gno
│       ├── builders/v0/
│       │   ├── builders.gno      first directory: pitch + link
│       │   └── builders_test.gno
│       ├── builders/v1/
│       │   ├── builders.gno      builder profiles gated by Gild work records
│       │   └── builders_test.gno
│       ├── builders/v2/
│       │   ├── builders.gno      profiles, reading work through gild/v1
│       │   └── builders_test.gno
│       ├── builders/v3/
│       │   ├── builders.gno      profiles, reading work from every board through gild/v2
│       │   └── builders_test.gno
│       └── grants/v0/
│           ├── grants.gno        builder grants gated on gild.HasVerified
│           └── grants_test.gno
└── web/                          static site on Vercel
    ├── index.html                landing page
    ├── hero3d.js                 3D hero (three.js)
    ├── flow.js                   animated money-flow diagram
    ├── theme.js / theme.css      light and dark mode
    ├── docs/index.html           user docs
    ├── llms.txt                  machine-readable summary for AI tools
    ├── api/badge.js              /badge/<address>: live SVG work badge
    ├── app/
    │   ├── index.html            app shell
    │   ├── app.js                board (search, filters), task, post, disputes, profiles, hiring, practice, wallet
    │   └── app.css
    ├── favicon.svg
    └── vercel.json
```

## Testing

129 tests across the nine parts. They cover every money path (approval,
claims after 7 days of silence, change requests, give-back, refunds) and each rule
that blocks the wrong caller or the wrong time. CI runs them on gno `master`
on every push, once for the testnet build and once for the mainnet build.

```bash
GNOROOT=/path/to/gno GNO=/path/to/gno ./gno/test.sh -v
```

| Part | Tests | Covers |
| --- | --- | --- |
| `rep/v0` | 7 | adding records, totals, recent-jobs limit, invalid input |
| `gild/v2` | 45 | everything in v1, plus disputes with and without an arbiter, Resolve at 0, 30 and 100%, stale arbiters, the review-window cutoff, verified counts (small rewards, repeat posters, reciprocal pairs) |
| `gild/v1` | 32 | everything in v0, plus gated tasks, direct offers, bad gates and invites, the combined record, gnoweb pages |
| `gild/v0` | 26 | every action, every guard, payouts, refunds, reads, rendering, escaping |
| `builders/v0` | 3 | join needs paid work, posters cannot join, live stats, update, leave |
| `builders/v1` | 3 | profiles need paid work, every field validated, only the owner can edit, gnoweb profile pages |
| `builders/v2` | 3 | the same rules, reading work from both boards through `gild/v1` |
| `builders/v3` | 3 | the same rules, reading work from every board through `gild/v2` |
| `grants/v0` | 7 | funding rules, claims need two verified posters (built on a real `gild/v2` record in the test), one claim per address, notes, an empty pool, the daily cap and its reset, gnoweb page and escaping |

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

> Gild runs on Gno.land **mainnet**, where rewards are real GNOT, and on the
> Onyx testnet, where test GNOT has no value and the chain may be reset.

## Roadmap

- [x] Board realm with escrow, claim after silence, change requests, give-back and refunds
- [x] Reusable work-record package
- [x] Web app with Adena: post, take, send work, approve, claim, cancel
- [x] gnoweb pages for the board, tasks and profiles
- [x] Builders: a directory gated by Gild work records
- [x] Builders page in the web app, with a join button
- [x] Builder profiles: name, bio, skills, links, open to work, edited only by their owner
- [x] Builders search, skill filter and sorting
- [x] Experience-gated tasks and direct offers (Hire), enforced by the contract
- [x] Practice mode: try a whole task without a wallet
- [x] Disputes with optional arbiters, and a 50/50 fallback
- [x] A verified work record that is harder to fake
- [x] Light and dark mode
- [x] Search, category filter and sorting on the board
- [x] Practice mode with disputes
- [x] Agent guide: use Gild from Claude, Cursor or Gemini through gnomcp
- [x] Mainnet deployment (`gnoland-1`, December 14, 2026)
- [x] Grants: a second realm that pays builders the record vouches for
- [x] Live work badge for READMEs and websites
- [ ] More realms built on the work record: bounty programs, gated chats, DAO voting weight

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
