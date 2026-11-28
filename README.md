# Gild

**Post work. Pay on proof.**

Gild is a paid task board on Gno.land. A poster locks the reward in a contract
before work starts. One doer takes the task and sends a link to the work. The
poster approves, and the contract pays the doer. If the poster goes silent for
7 days, the doer can claim the reward themselves.

Nobody holds the money. Not Gild, not the poster. The rules live in the realm.

- **App:** https://gild-orcin.vercel.app/app
- **Board realm (Onyx testnet):** [`gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0)
- **Work-record package:** [`gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0`](https://onyx.testnets.gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0)
- **Docs:** https://gild-orcin.vercel.app/docs

## Why

Small paid tasks are hard to trust in both directions. Doers worry they will
not get paid. Posters worry they will pay for nothing. Escrow services fix this
with a middleman and a fee. Gild fixes it with a contract:

| Risk | What Gild does |
| --- | --- |
| Poster never pays | The reward is locked before work starts. After work is sent, the poster cannot cancel. Silence for 7 days pays the doer. |
| Doer never delivers | The poster can cancel and get a full refund if nobody takes the task, or if no work arrives by the deadline. |
| Endless revisions | The poster can ask for changes once. Then they approve, or the 7-day clock decides. |
| Fake reputation | Every payout is written to an on-chain work record. It cannot be bought or edited. |

Gild takes no fee.

## The work record is a building block

Each payout adds to a public record per address: tasks done, GNOT earned, and
the latest jobs. Any realm can read it with one call:

```go
import "gno.land/r/<namespace>/gild/v0"

if gild.HasCompleted(caller, 3) { /* trusted contributor */ }
```

**[Gild Builders](gno/r/thesithunyein/builders/v0)** shows this in practice:
a public directory that only people with paid Gild work can join. It asks the
Gild realm directly when you join and every time the page renders, so the stats
are always live. No oracle, no admin list, no copying.

## How it is built

```
gno/
  p/thesithunyein/rep/v0        work-record package (no coins, reusable)
  r/thesithunyein/gild/v0       the board: tasks, escrow, payouts, gnoweb pages, JSON reads
  r/thesithunyein/builders/v0   directory gated by Gild work records
  test.sh                       runs every test against a gno checkout
  deploy.sh / deploy.ps1        deploys under your address namespace
web/
  index.html, docs/             site
  app/                          the app: board, task, post, profile (no backend)
brand/                          logo files
```

- **No backend.** The app reads the realm over Gno RPC (`vm/qeval` on JSON
  functions) and writes through the Adena wallet. Every number on screen comes
  from the chain.
- **Safe payouts.** State changes happen before coins move. `Post` only
  accepts direct user calls with exactly one `ugnot` coin. All text input is
  length-checked and rejects control characters. JSON and markdown output is
  escaped.
- **Tested.** 42 tests across the three packages cover every money path:
  approval, auto-pay after silence, change requests, give-back, refunds, and
  each rule that blocks the wrong caller or the wrong time.

## Run the tests

```bash
GNOROOT=/path/to/gno GNO=/path/to/gno ./gno/test.sh
```

## Deploy your own

```bash
KEY=mykey ADDR=g1... ./gno/deploy.sh                      # macOS / Linux
.\gno\deploy.ps1 -Key mykey -Addr g1...                    # Windows
```

Custom namespaces are not open yet, so the scripts publish under your address,
for example `gno.land/r/g1.../gild/v0`. See [`gno/README.md`](gno/README.md)
for the full rules, the read API and CLI examples.

## Status

Live on the Onyx testnet since November 2026. The full flow (post, take, send
work, approve and pay) has been run end to end on chain, including from the
Adena wallet in the browser.

Built for the Gnome Tavern Hackathon by [Sithu Nyein](https://github.com/thesithunyein).
