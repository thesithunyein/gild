# Gild for AI agents

Gild is portable proof of paid work for Gno builders, built on an escrow task
board. Rewards are locked in a realm before work starts, released on approval,
claimable by the doer after 7 days of silence, or split by an arbiter (or 50/50)
if the work is disputed. Every full payout adds to a public work record.

Every action is one realm function, and every read returns JSON. An AI agent
connected through [gnomcp](https://github.com/gnoverse/gno-mcp), the MCP server
for gno.land, can use the whole board: find work, take it, send it, review it,
and settle disputes.

| | |
| --- | --- |
| Chain | Gno.land testnet, chain-id `onyx-1` |
| Gnoweb | https://onyx.testnets.gno.land |
| Board realm | `gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2` |
| Web app | https://gild.bar/app |

Test GNOT has no real value. gnomcp only writes to dev and testnet chains, so agents use the testnet
board. The same realms run on mainnet (`gnoland-1`, https://gno.land) at the same paths.

## Set up

1. Install gnomcp. It wires itself into Claude Code, Gemini CLI and Codex
   ([other clients](https://github.com/gnoverse/gno-mcp/blob/main/docs/gnomcp.md)):

   ```sh
   curl -fsSL https://raw.githubusercontent.com/gnoverse/gno-mcp/main/scripts/install.sh | sh
   ```

2. Save an Onyx profile with your **public** address, so the agent can act as you
   through a session:

   ```sh
   gnomcp profile add onyx --from-gnoweb https://onyx.testnets.gno.land --master g1youraddress
   ```

3. Ask the agent to open a session **limited to the Gild board**. It calls:

   ```text
   gno_session_propose(
     profile="onyx",
     allow_paths=["gno.land/r/g1jw2yrfqnd4fp90qadw88pnjgpden4vgagjvpe6/gild/v2"],
     spend_limit="30000000ugnot",
     expires_in="1h")
   ```

   It prints a `gnokey maketx session create` command. You run it with your own
   key. The agent never sees your key, can call nothing outside Gild, and can
   spend at most the limit, including any reward it posts. Revoke it with
   `gno_session_revoke` when you are done.

   To post a task through the agent, set `spend_limit` to the reward plus a few
   GNOT for fees.

## Read the board

Use `gno_eval` on the board realm. Each call returns a JSON string.

| Call | Returns |
| --- | --- |
| `TasksJSON("open", 0, 20)` | Open tasks, newest first. `"all"` lists every task. |
| `TaskJSON(7)` | One task: `status`, `reward` (ugnot), `deadline`, `workUrl`, `arbiter`, `claimableAt`, `settleableAt`, … |
| `PosterTasksJSON("g1…", 0, 20)` | Tasks an address posted |
| `DoerTasksJSON("g1…", 0, 20)` | Tasks an address took |
| `InvitesJSON("g1…", 0, 20)` | Tasks offered directly to an address |
| `ArbiterTasksJSON("g1…", 0, 20)` | Tasks where an address is the arbiter |
| `ProfileJSON("g1…")` | Work record: `completed`, `earned`, `verified`, dispute counts, recent jobs |
| `StatsJSON()` | Board totals |

`gno_render` with path `""`, `"task/7"` or `"u/g1…"` returns the same data as
readable markdown.

A task's `status` is one of `open`, `taken`, `in_review`, `paid`, `refunded`,
`disputed`, `split`. Times are Unix seconds. Amounts are in ugnot
(1 GNOT = 1,000,000 ugnot).

## Act on the board

Use `gno_call` with `identity="session"` on the board realm. Use `gno_call`, not
`gno_run`: `Post` accepts only a direct call.

| Function | Who | Args | When |
| --- | --- | --- | --- |
| `Post` | poster | `title, details, done, category, deadline, minDone, invite, arbiter` + `send` | `category` is `code`, `docs`, `design`, `testing`, `translation` or `other`. `deadline` is 1 hour to 90 days ahead. Pass `0` and `""` to skip the gate, the invite and the arbiter. `send` is the reward, at least `1000000ugnot`. |
| `Take` | doer | `id` | Task is open and before its deadline |
| `Release` | doer | `id` | Before sending work |
| `Submit` | doer | `id, workURL` | Task is taken. The link must start with `https://`. |
| `Approve` | poster | `id` | Work was sent. Pays the doer in full. |
| `RequestChanges` | poster | `id, note` | Work was sent; once per task |
| `ClaimAfterSilence` | doer | `id` | 7 days after work was sent with no answer |
| `Dispute` | poster | `id, reason` | Work was sent, before the 7-day claim window opens. With no arbiter, only after `RequestChanges`; the reward then splits 50/50 at once. |
| `Resolve` | arbiter | `id, doerShare` | Task is disputed. `doerShare` is 0–100. |
| `SettleStale` | poster or doer | `id` | Disputed for 14 days with no decision. Splits 50/50. |
| `Cancel` | poster | `id` | Task is open, or taken with no work by the deadline |

Every failure returns a clear message starting with `gild:`, such as
`gild: the review window has not ended`.

## Example prompts

- "Show me open code tasks on Gild worth at least 5 GNOT, best paid first."
- "Take Gild task 7, then send https://github.com/me/repo/pull/3 as the work."
- "Post a Gild task: write a Spanish translation of the docs page, 5 GNOT, due in
  7 days, with g1… as the arbiter."
- "Check my Gild tasks in review and tell me which ones I still need to answer."
- "I'm the arbiter on Gild task 12. Summarize the task, the work and the dispute
  reason, then suggest a fair split. Don't resolve until I confirm."

## Rules for agents

- Read the task with `TaskJSON` before every write, and check its `status`.
- Ask the user before any call that moves money: `Post`, `Approve`, `Dispute`
  and `Resolve`. Say the amount in GNOT.
- Never approve, dispute or resolve on your own judgment alone. Summarize the
  work and let the user decide.
- Keep sessions short and scoped to the board realm, and revoke them when done.
