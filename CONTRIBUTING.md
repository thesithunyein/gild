# Contributing to Gild

Thanks for helping. Gild is small on purpose, so clear, focused changes are
the easiest to accept.

## Ways to help

- **Report a bug.** Open an issue with what you did, what you expected, and
  what happened. A task ID or transaction hash helps a lot.
- **Suggest a feature.** Open an issue first, so we can agree on the shape
  before you write code.
- **Take a task.** Open tasks on the [board](https://gild-orcin.vercel.app/app)
  are paid. Some of them are about Gild itself.
- **Send a pull request.** Fixes, tests and docs are always welcome.

Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Set up

You need Go and a checkout of [gnolang/gno](https://github.com/gnolang/gno)
with the `gno` binary built.

```bash
git clone https://github.com/thesithunyein/gild
cd gild
GNOROOT=/path/to/gno GNO=/path/to/gno ./gno/test.sh -v
```

The web app is static. Serve the `web/` folder with any local server, for
example `npx serve web`, and open `/app`.

## Pull request checklist

- [ ] Tests pass: `./gno/test.sh`
- [ ] New behaviour has a test, especially anything that moves coins
- [ ] Code is formatted: `gno fmt -w` on changed `.gno` files
- [ ] Every money path still updates state **before** sending coins
- [ ] User text is still length-checked and escaped on output
- [ ] Docs updated if a rule, function or command changed
  (`README.md`, `gno/README.md`, `web/docs`)

## Style

- Short names, short functions, plain comments that say why.
- One error message per failure, defined in `errors.gno`.
- Keep the UI copy short and simple. If a sentence needs a comma, try two
  sentences.

## Versioning

Deployed realms cannot change. Breaking changes ship as a new path
(`gild/v1`), never by editing `v0`.

By contributing, you agree that your work is licensed under the
[MIT License](LICENSE) and that you follow the
[Code of Conduct](CODE_OF_CONDUCT.md).
