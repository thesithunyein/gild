# Gild contract

Post work. Pay on proof.

Gild is a paid task board on Gno.land. A poster locks a reward in the realm. One
doer takes the task and sends a link to the work. The poster approves and the
realm pays the doer. Every payout is written to a public work record that other
realms can read.

| Package | Path | What it does |
| --- | --- | --- |
| Board realm | `gno.land/r/<namespace>/gild/v0` | Tasks, locked rewards, payouts, refunds, gnoweb pages |
| Work records | `gno.land/p/<namespace>/rep/v0` | Per-address record of paid work. Holds no coins. Reusable by any realm. |
| Builders | `gno.land/r/<namespace>/builders/v0` | Directory that only people with paid Gild work can join. Reads `gild.HasCompleted` live. |

## Money rules

All amounts are in `ugnot`. 1 GNOT = 1,000,000 ugnot.

| Action | Who | Allowed when | Effect |
| --- | --- | --- | --- |
| `Post` | Anyone, direct `maketx call` | Exactly one `ugnot` coin sent, 1 GNOT or more; deadline 1 hour to 90 days away | Reward locked in the realm |
| `Take` | Anyone but the poster | Task open and before the deadline | Task assigned to the caller |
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
for the data they add (100 ugnot per byte).

## Security notes

- `Post` reads `unsafe.OriginSend()`, so it accepts only direct user calls
  (`cur.Previous().IsUserCall()`), as the Gno security guide requires for
  payment-guarded functions. Calls through another realm or `maketx run` are
  rejected.
- State changes before every transfer. No caller-supplied functions are run.
- No exported function returns a pointer to internal state. Reads return
  strings or numbers.
- User text is length-checked, control characters are rejected, and it is
  escaped for both JSON and markdown output. Work links must be `https://`.

## Read API

For apps (all return JSON strings):

- `TaskJSON(id)`
- `TasksJSON(filter, offset, limit)`: `filter` is `"open"` or `"all"`, newest first, up to 50 per page
- `PosterTasksJSON(addr, offset, limit)`, `DoerTasksJSON(addr, offset, limit)`
- `ProfileJSON(addr)`, `StatsJSON()`

For other realms:

- `Completed(addr) int`, `Earned(addr) int64`, `HasCompleted(addr, n) bool`

gnoweb pages: `/r/<namespace>/gild/v0`, `:task/<id>`, `:u/<address>`.

## Test

The tests run against a local checkout of [gnolang/gno](https://github.com/gnolang/gno).
They pass on both `master` and the `chain/mainnet` release that the Onyx testnet runs.

```sh
GNOROOT=/path/to/gno GNO=gno ./test.sh -v
```

## Deploy

Windows: `powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Key mykey -Addr g1yourAddress` (add `-DryRun` to print only).

macOS or Linux:

Custom namespaces are not open yet, so Gild deploys under your address. The
script rewrites the namespace, leaves test files out, and uploads the package
before the realm. `gnokey` simulates each transaction before sending it.

```sh
KEY=mykey ADDR=g1yourAddress ./deploy.sh            # Onyx testnet
DRY_RUN=1 KEY=mykey ADDR=g1yourAddress ./deploy.sh  # print commands only
```

Check the gas price first with
`gnokey query auth/gasprice -remote https://rpc.onyx.testnets.gno.land:443`
and set `GAS_FEE` if needed.

## Use it from the command line

```sh
# Post a task with a 5 GNOT reward (deadline is a Unix time)
gnokey maketx call -pkgpath gno.land/r/$ADDR/gild/v0 -func Post \
  -args "Write a guide to avl trees" -args "One working example." \
  -args "Under 1500 words." -args "docs" -args 1767225600 \
  -send 5000000ugnot -gas-fee 1000000ugnot -gas-wanted 20000000 \
  -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 mykey

# Take it, send work, approve
gnokey maketx call -pkgpath gno.land/r/$ADDR/gild/v0 -func Take -args 1 ...
gnokey maketx call -pkgpath gno.land/r/$ADDR/gild/v0 -func Submit -args 1 -args "https://github.com/you/repo/pull/1" ...
gnokey maketx call -pkgpath gno.land/r/$ADDR/gild/v0 -func Approve -args 1 ...
```

Categories: `code`, `docs`, `design`, `testing`, `translation`, `other`.
