#!/usr/bin/env bash
# Run the Gild contract tests against a local gno checkout.
# Usage: GNOROOT=/path/to/gno GNO=/path/to/gno-binary ./test.sh [-v]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${GNOROOT:?set GNOROOT to a gno repo checkout}"
GNO="${GNO:-gno}"
ex="$GNOROOT/examples/gno.land"
rm -rf "${ex:?}/p/thesithunyein" "${ex:?}/r/thesithunyein"
mkdir -p "$ex/p/thesithunyein" "$ex/r/thesithunyein"
cp -r "$here/p/thesithunyein/rep" "$ex/p/thesithunyein/"
cp -r "$here/r/thesithunyein/gild" "$here/r/thesithunyein/builders" "$here/r/thesithunyein/grants" "$ex/r/thesithunyein/"
cd "$GNOROOT/examples"
"$GNO" test "$@" ./gno.land/p/thesithunyein/rep/v0/ ./gno.land/r/thesithunyein/gild/v0/ ./gno.land/r/thesithunyein/builders/v0/ ./gno.land/r/thesithunyein/builders/v1/ ./gno.land/r/thesithunyein/gild/v1/ ./gno.land/r/thesithunyein/builders/v2/ ./gno.land/r/thesithunyein/gild/v2/ ./gno.land/r/thesithunyein/grants/v0/ ./gno.land/r/thesithunyein/builders/v3/
