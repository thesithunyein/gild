# Gild contracts

Post work. Pay on proof.

Gild is a paid task board on Gno.land. A poster locks a reward in the realm. One
doer takes the task and sends a link to the work. The poster approves and the
realm pays the doer. Every payout is written to a public work record that other
realms can read.

| Part | Path | What it does |
| --- | --- | --- |
| Board realm | `gno.land/r/<namespace>/gild/v1` | Tasks, locked rewards, payouts, refunds, experience-gated tasks, direct offers, gnoweb pages, JSON reads |
| First board | `gno.land/r/<namespace>/gild/v0` | The original board. Its tasks keep running; v1 reads its work record. |
| Work records | `gno.land/p/<namespace>/rep/v0` | Per-address record of paid work. Holds no coins. Reusable by any realm. |
| Builders realm | `gno.land/r/<namespace>/builders/v0` | First directory: pitch and link |
| Profiles realm | `gno.land/r/<namespace>/builders/v1` | Builder profiles that only people with paid Gild work can create |
| Builders | `gno.land/r/<namespace>/builders/v2` | The same profiles, reading work from both boards through `gild/v1` |

## Live on mainnet (`gnoland-1`)

Namespace: `g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6`

| Part | Link | Status |
| --- | --- | --- |
| Board realm | [gild/v2](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2) | Live |
| Work records | [rep/v0](https://gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) | Live |
| Builders | [builders/v3](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v3) | Live |
| Grants | [grants/v0](https://gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/grants/v0) | Live |

Mainnet uses [`mainnet/gild/v2/legacy.gno`](mainnet/gild/v2/legacy.gno), which
starts the record fresh instead of importing the testnet-only boards.

## Also on Onyx (testnet)

Same namespace. The current parts (`gild/v2`, `builders/v3`, `grants/v0`) plus
the earlier versions below.

| Part | Link | Status |
| --- | --- | --- |
| Board realm | [gild/v1](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v1) | Live |
| First board | [gild/v0](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) | Live |
| Work records | [rep/v0](https://onyx.testnets.gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) | Live |
| Builders realm | [builders/v0](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v0) | Live |
| Profiles realm | [builders/v1](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v1) | Live |
| Builders | [builders/v2](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v2) | Live |

## Money rules

All amounts are in `ugnot`. 1 GNOT = 1,000,000 ugnot.

| Action | Who | Allowed when | Effect |
| --- | --- | --- | --- |
| `Post` | Anyone, direct `maketx call` | Exactly one `ugnot` coin sent, 1 GNOT or more; deadline 1 hour to 90 days away; `minDone` 0 to 100; `invite` empty or a valid address that is not the poster | Reward locked in the realm |
| `Take` | Anyone but the poster; only `invite` if set; only people with `minDone` paid Gild tasks if set | Task open and before the deadline | Task assigned to the caller |
| `Release` | The doer | Task taken, no work sent | Task open again; any change request cleared |
| `Submit` | The doer | Task taken | Work link stored; 7-day review clock starts |
| `Approve` | The poster | Work sent | Full reward paid to the doer |
| `RequestChanges` | The poster | Work sent, not used before | Back to the doer; deadline pushed to at least 3 days from now |
| `ClaimAfterSilence` | The doer | 7 days after work was sent | Full reward paid to the doer |
| `Cancel` | The poster | Task open, or taken with no work by the deadline | Full reward returned to the poster |

Two guarantees follow from these rules:

- **The doer is protected.** Once work is sent, the poster cannot cancel. They
  approve, ask for changes once, or the doer claims after 7 days.
- **The poster is protected.** If nobody takes the task, or the doer sends
  nothing by the deadline, the poster gets the full reward back.

Gild takes no fee. Callers pay the normal network gas and the storage deposit
for the data they add.

### Disputes (gild/v2)

`gild/v2` keeps every rule above and adds an optional `arbiter` argument to
`Post` (after `invite`) plus three actions:

| Action | Who | Allowed when | Effect |
| --- | --- | --- | --- |
| `Post(..., invite, arbiter)` | as above | `arbiter` empty, or a valid address that is not the poster and not `invite` | Task stores its arbiter; the arbiter can never take it |
| `Dispute(id, reason)` | The poster | Work sent, before the 7-day review window ends; with no arbiter, only after `RequestChanges` was used | With an arbiter: task waits for `Resolve`. With none: reward split 50/50 at once |
| `Resolve(id, doerShare)` | The arbiter | Task disputed | `doerShare`% (0–100) to the doer, the rest to the poster. 100 is a full payout and counts on the record; 0 is a full refund |
| `SettleStale(id)` | The poster or the doer | Disputed for 14 days with no decision | Reward split 50/50 |

What this changes:

- **The poster is no longer forced to pay for junk.** In v1 the only answers
  to sent work were approve, ask for changes once, or let the doer claim after
  7 days of silence. Now
  the poster can dispute.
- **The doer still cannot be cheated out of honest work.** A dispute must
  come before the doer can claim; with no arbiter the doer always gets one round of
  changes and still receives half; an absent arbiter cannot lock the money.
- **Disputes are public.** `Disputes(addr)` and `ProfileJSON` show how many
  disputes each address raised, received and decided.

### Verified record (gild/v2)

`Verified(addr)` counts distinct posters who paid `addr` in full, for a task
of at least 5 GNOT, leaving out any poster `addr` had already paid the other
way. Gated tasks on v2 check `HasVerified(caller, minDone)`. `Completed` still
counts every paid task on every board, for display.

## Work records and Builders

`rep/v0` keeps, per address: tasks completed, GNOT earned, tasks paid out as a
poster, GNOT spent, and the 20 latest jobs. Only the Gild realm writes to its
book; anyone can read it.

Other realms read it through the board realm:

```go
import "gno.land/r/<namespace>/gild/v0"

gild.Completed(addr)       // int: paid tasks finished
gild.Earned(addr)          // int64: ugnot earned
gild.HasCompleted(addr, n) // bool: at least n paid tasks
```

`builders/v0` is a working example. `Join(pitch, link)` succeeds only if
`gild.HasCompleted(caller, 1)`. The directory stores the pitch and link, and
reads tasks done and GNOT earned live from Gild every time it renders, so the
numbers cannot go stale or be edited. Posters who only paid, and never did
work, cannot join.

| Builders function | What it does |
| --- | --- |
| `Join(pitch, link)` | Add or update your entry. Pitch 1–160 characters, optional `https://` link. |
| `Leave()` | Remove your entry |
| `IsListed(addr)`, `Size()` | Simple reads |
| `BuildersJSON(offset, limit)` | Entries with live Gild stats, for apps |

`builders/v1` replaces the pitch with a full profile. Each builder edits only
their own; the realm uses `cur.Previous().Address()` and has no admin.

| Profiles function | What it does |
| --- | --- |
| `SetProfile(name, headline, bio, skills, website, github, x, open)` | Create or update your profile. Name 1–40, headline 1–160, bio up to 600, up to 6 comma-separated skills, optional `https://` website, GitHub username and X handle. |
| `SetOpen(open)` | Flip only the open-to-work switch |
| `Leave()` | Remove your profile. Your Gild record stays. |
| `ProfileJSON(addr)` | One profile with live Gild stats, or `null` |
| `BuildersJSON(offset, limit)` | All profiles with live Gild stats |
| `Render("u/<addr>")` | A profile page on gnoweb |

## Grants (grants/v0)

A second realm built on the work record. It imports `gild/v2` and trusts it
with one call.

| Action | Who | Allowed when | Effect |
| --- | --- | --- | --- |
| `Fund` | Anyone, direct `maketx call` | One `ugnot` coin of 1 GNOT or more | Added to the pool. Funds only leave as grants. |
| `Claim(note)` | A builder | `gild.HasVerified(caller, 2)`, never claimed before, pool has 5 GNOT, fewer than 5 grants paid today (UTC), note of 1 to 280 characters | 5 GNOT sent to the caller |

Reads: `StatsJSON()`, `StatusJSON(addr)`, `GrantsJSON(offset, limit)`,
`Eligible(addr)`, `HasClaimed(addr)`, `Pool()`, `ClaimsLeftToday()`.

`Verified` raises the cost of a fake record but is not proof of identity, so
grants are small, once per address, and capped per day. No admin key.

## Security notes

- `Post` reads `unsafe.OriginSend()`, so it accepts only direct user calls
  (`cur.Previous().IsUserCall()`), as the Gno security guide requires for
  payment-guarded functions. Calls through another realm or `maketx run` are
  rejected.
- State changes before every transfer. No caller-supplied functions are run.
- No exported function returns a pointer to internal state. Reads return
  strings or numbers.
- User text is length-checked, control characters are rejected, and it is
  escaped for both JSON and markdown output. Links must be `https://` with no
  spaces or markdown characters.
- Builders holds no coins and trusts only the Gild realm for proof.

## Read API (board realm)

For apps (all return JSON strings):

- `TaskJSON(id)`: one task, or `null` if it does not exist
- `TasksJSON(filter, offset, limit)`: `filter` is `"open"` or `"all"`, newest first, up to 50 per page
- `PosterTasksJSON(addr, offset, limit)`, `DoerTasksJSON(addr, offset, limit)`
- `InvitesJSON(addr, offset, limit)`: tasks offered directly to `addr` (v1)
- `ProfileJSON(addr)`, `StatsJSON()`

Each task in v1 also has `minDone` (0 = anyone) and `invite` (`""` = open to all).

On `gild/v1`, `Completed`, `Earned`, `HasCompleted` and the `completed` and
`earned` fields of `ProfileJSON` count paid work on **both** boards. `StatsJSON`,
`posted`, `spent` and `recent` cover v1 only; add `gild/v0` for all-time totals.

gnoweb pages: `/r/<namespace>/gild/v1`, `:task/<id>`, `:u/<address>`. Task pages
link each next step to gnoweb's action form (`$help&func=…`).

The web app calls these with `vm/qeval` over the public RPC. It has no backend.

## Test

74 tests across the six parts: every money path (approval, claim after
silence, change requests, give-back, refunds) and each rule that blocks the
wrong caller or the wrong time. They run against a local checkout of
[gnolang/gno](https://github.com/gnolang/gno) and pass on both `master` and
the `chain/mainnet` release that the Onyx testnet runs.

```sh
GNOROOT=/path/to/gno GNO=gno ./test.sh -v
```

## Deploy

Custom namespaces are not open yet, so Gild deploys under your address. The
scripts rewrite the namespace, leave test files out, and upload in import
order: `rep`, then `gild`, then `builders`. `gnokey` simulates each
transaction before sending it.

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Key mykey -Addr g1yourAddress
# some parts only:     ... -Only board,directory   (board = gild/v1, directory = builders/v2, board2 = gild/v2)
# print commands only: ... -DryRun
```

macOS or Linux:

```sh
KEY=mykey ADDR=g1yourAddress ./deploy.sh                # all parts, Onyx testnet
ONLY="board directory" KEY=mykey ADDR=g1yourAddress ./deploy.sh  # some parts only
DRY_RUN=1 KEY=mykey ADDR=g1yourAddress ./deploy.sh      # print commands only
```

New packages pass a security check before they appear on gnoweb. This can
take a while after `gnokey` prints `OK!`.

## Use it from the command line

```sh
R=gno.land/r/g1yourAddress/gild/v2
NET="-gas-fee 1000000ugnot -gas-wanted 20000000 -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443"

# Post a task with a 5 GNOT reward (deadline is a Unix time)
gnokey maketx call -pkgpath $R -func Post \
  -args "Write a guide to avl trees" -args "One working example." \
  -args "Under 1500 words." -args "docs" -args 1767225600 \
  -args 0 -args "" -args "" \
  -send 5000000ugnot $NET mykey

# Same, but only for people paid by 3 different posters (-args 3 -args "" -args ""),
# offered to one person (-args 0 -args g1theirAddress -args ""),
# or with an arbiter (-args 0 -args "" -args g1arbiterAddress).

# Take it, send work, approve
gnokey maketx call -pkgpath $R -func Take -args 1 $NET doerkey
gnokey maketx call -pkgpath $R -func Submit -args 1 -args "https://github.com/you/repo/pull/1" $NET doerkey
gnokey maketx call -pkgpath $R -func Approve -args 1 $NET mykey

# Or dispute it, and the arbiter decides the doer's share (here 70%)
gnokey maketx call -pkgpath $R -func Dispute -args 1 -args "Tests fail" $NET mykey
gnokey maketx call -pkgpath $R -func Resolve -args 1 -args 70 $NET arbiterkey

# Read
gnokey query vm/qeval -data "$R.TaskJSON(1)" -remote https://rpc.onyx.testnets.gno.land:443
```

Categories: `code`, `docs`, `design`, `testing`, `translation`, `other`.
