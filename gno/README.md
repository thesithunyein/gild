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

## Live on Onyx (testnet)

Namespace: `g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6`

| Part | Link | Status |
| --- | --- | --- |
| Board realm | [gild/v1](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v1) | Deployed, waiting for package approval |
| First board | [gild/v0](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v0) | Live |
| Work records | [rep/v0](https://onyx.testnets.gno.land/p/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/rep/v0) | Live |
| Builders realm | [builders/v0](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v0) | Live |
| Profiles realm | [builders/v1](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v1) | Live |
| Builders | [builders/v2](https://onyx.testnets.gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/builders/v2) | Deployed, waiting for package approval |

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

74 tests across the six parts: every money path (approval, auto-pay after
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
# some parts only:     ... -Only board,directory   (board = gild/v1, directory = builders/v2)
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
R=gno.land/r/g1yourAddress/gild/v1
NET="-gas-fee 1000000ugnot -gas-wanted 20000000 -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443"

# Post a task with a 5 GNOT reward (deadline is a Unix time)
gnokey maketx call -pkgpath $R -func Post \
  -args "Write a guide to avl trees" -args "One working example." \
  -args "Under 1500 words." -args "docs" -args 1767225600 \
  -args 0 -args "" \
  -send 5000000ugnot $NET mykey

# Same, but only for people with 3 paid Gild tasks (-args 3 -args ""),
# or offered to one person (-args 0 -args g1theirAddress).

# Take it, send work, approve
gnokey maketx call -pkgpath $R -func Take -args 1 $NET doerkey
gnokey maketx call -pkgpath $R -func Submit -args 1 -args "https://github.com/you/repo/pull/1" $NET doerkey
gnokey maketx call -pkgpath $R -func Approve -args 1 $NET mykey

# Read
gnokey query vm/qeval -data "$R.TaskJSON(1)" -remote https://rpc.onyx.testnets.gno.land:443
```

Categories: `code`, `docs`, `design`, `testing`, `translation`, `other`.
