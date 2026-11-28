# Gild

**Post work. Pay on proof.**

Gild is a paid task board on Gno.land. A poster locks the reward in a contract
before work starts. One doer takes the task and sends a link to the work. The
poster approves, and the contract pays the doer. If the poster goes silent for
7 days, the doer can claim the reward themselves.

Nobody holds the money. Not Gild, not the poster. The rules live in the realm.

| | |
| --- | --- |
| **App** | https://gild-orcin.vercel.app/app |
| **Website and docs** | https://gild-orcin.vercel.app · [/docs](https://gild-orcin.vercel.app/docs) |
| **Board realm (Onyx testnet)** | [`gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) |
| **Work-record package** | [`gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0`](https://onyx.testnets.gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) |
| **Builders realm** | [`gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v0`](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v0) (deploy pending) |

## Why

Small paid tasks are hard to trust in both directions. Doers worry they will
not get paid. Posters worry they will pay for nothing. Escrow services fix this
with a middleman and a fee. Gild fixes it with a contract:

| Risk | What Gild does |
| --- | --- |
| Poster never pays | The reward is locked before work starts. After work is sent, the poster cannot cancel. Silence for 7 days pays the doer. |
| Doer never delivers | The poster gets a full refund if nobody takes the task, or if no work arrives by the deadline. |
| Endless revisions | The poster can ask for changes once. Then they approve, or the 7-day clock decides. |
| Fake reputation | Every payout is written to an on-chain work record. It cannot be bought or edited. |

Gild takes no fee. You only pay the normal Gno.land network fee.

## How to use it

You need [Adena](https://adena.app), the Gno.land wallet, in Chrome, Brave or
Edge, and some test GNOT from the [faucet](https://faucet.gno.land).

**Post a task**

1. Open the [app](https://gild-orcin.vercel.app/app) and click **Connect wallet**.
   Gild adds and switches Adena to the Onyx testnet for you.
2. Click **Post a task**. Write a title, the details, and what "done" means.
   Pick a reward (1 GNOT or more) and a deadline. A live preview shows the card.
3. Click **Lock reward and post** and confirm in Adena. The reward is now
   locked in the realm.
4. When work arrives, click **Approve and pay**, or ask for changes once.

**Do a task**

1. On the board, open an open task and click **Take this task**. Only you can
   work on it now.
2. Paste a link to your work (it must start with `https://`) and click
   **Send work**.
3. Get paid when the poster approves, or click **Claim reward** if they stay
   silent for 7 days.

Your profile (**My tasks**) shows the tasks you took and posted, and your
record: tasks done and GNOT earned.

Everything also works without the website: the realm renders the board, task
pages and profiles on gnoweb, and every action can be called with `gnokey`.
See [`gno/README.md`](gno/README.md).

## The work record is a building block

Each payout adds to a public record per address. Any realm can read it with
one call:

```go
import "gno.land/r/<namespace>/gild/v0"

if gild.HasCompleted(caller, 3) { /* trusted contributor */ }
```

**Gild Builders** ([source](gno/r/thesithunyein/builders/v0)) shows this in
practice: a public directory that only people with paid Gild work can join. It
asks the Gild realm directly when you join and every time the page renders, so
the stats are always live. No oracle, no admin list, no copying. People who
only posted and paid, but never did work, cannot join.

## On chain so far

The full flow has been run end to end on Onyx:

| Task | Flow | Result |
| --- | --- | --- |
| [#1](https://gild-orcin.vercel.app/app#/task/1) Test run: confirm Gild pays on approval | Post, take, send work, approve, from `gnokey` | 5 GNOT paid |
| [#2](https://gild-orcin.vercel.app/app#/task/2) Try Gild: take this task and send a link | Take and send work from the **Adena wallet in the web app**, approve from `gnokey` | 2 GNOT paid |

Both are labelled as tests. Real tasks are posted from the project wallet.

## How it is built

```
gno/
  p/thesithunyein/rep/v0        work-record package (no coins, reusable)
  r/thesithunyein/gild/v0       the board: tasks, escrow, payouts, gnoweb pages, JSON reads
  r/thesithunyein/builders/v0   directory gated by Gild work records
  test.sh                       runs every test against a gno checkout
  deploy.sh, deploy.ps1         deploy under your address namespace
web/
  index.html, docs/             website
  app/                          the app: board, task, post, profile (no backend)
brand/                          logo files
```

- **No backend.** The app reads the realm over Gno RPC (`vm/qeval` on JSON
  functions) and writes through the Adena wallet. Every number on screen comes
  from the chain. After each action, the app watches the chain until the change
  shows up, so the page is never stale.
- **Safe payouts.** State changes happen before coins move. `Post` only
  accepts direct user calls with exactly one `ugnot` coin. All text input is
  length-checked and rejects control characters. JSON and markdown output is
  escaped.
- **Tested.** 42 tests across the three parts cover every money path:
  approval, auto-pay after silence, change requests, give-back, refunds, and
  each rule that blocks the wrong caller or the wrong time. They pass on both
  gno `master` and `chain/mainnet`.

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
for example `gno.land/r/g1.../gild/v0`. The web app is static: change `OWNER`
in `web/app/app.js` to point it at your deployment. See
[`gno/README.md`](gno/README.md) for the full rules, the read API and CLI
examples.

## Roadmap

- Deploy to mainnet when transfers open, and keep the testnet board running.
- Builders page in the app, with a join button.
- Task search and categories on the board.
- More realms that use the work record: grants, bounty programs, gated chats.

## License

Code deployed to Gno.land is subject to the Gno.land Network License. The rest
of this repository is © 2026 Sithu Nyein. Built for the Gnome Tavern Hackathon
by [Sithu Nyein](https://github.com/thesithunyein).
