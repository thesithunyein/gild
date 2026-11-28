# Security policy

Gild moves real value on chain, so security reports come first.

## Supported versions

| Part | Version | Supported |
| --- | --- | --- |
| Board realm | `gild/v0` | Yes |
| Work records | `rep/v0` | Yes |
| Builders realm | `builders/v0` | Yes |
| Web app | `main` branch, as deployed | Yes |

Gild currently runs on the Onyx testnet. Test GNOT has no real value, but
please treat every report as if it did.

## Report a vulnerability

**Please do not open a public issue.**

Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository.

Please include:

- What the problem is and which part it affects
- Steps to reproduce, or a transaction or test that shows it
- What an attacker could gain: lock, steal, or block funds; fake records; break the app

## What to expect

- A reply within 72 hours confirming we received the report.
- An assessment and a plan within 7 days.
- Credit in the release notes, if you want it, once a fix is out.

Realms on Gno.land cannot be edited after they are deployed. A fix ships as a
new version (for example `gild/v1`), and the app and docs move to it. We will
tell users how to close out tasks on the old version.

## In scope

- Anything that lets someone take locked rewards outside the rules in
  [`gno/README.md`](gno/README.md#money-rules)
- Anything that blocks a poster's refund or a doer's payout when the rules
  say they are owed
- Ways to add, change or remove work records without a real payout
- Injection through task text, links or notes into gnoweb pages or the app
- The web app signing a different transaction than the one shown

## Out of scope

- Bugs in Gno.land, Adena or the Onyx testnet itself (please report those to
  their own projects)
- Network fees, testnet resets, or RPC downtime
- Social engineering of users
