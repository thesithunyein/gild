#!/usr/bin/env bash
# Run the Gild contract tests against a local gno checkout.
# Usage: GNOROOT=/path/to/gno GNO=/path/to/gno-binary ./test.sh [-v]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${GNOROOT:?set GNOROOT to a gno repo checkout}"
GNO="${GNO:-gno}"
ex="$GNOROOT/examples/gno.land"
# Only ever delete a copy this script made: each one is marked with a file.
marker=".gild-test-copy"
for d in "$ex/p/thesithunyein" "$ex/r/thesithunyein"; do
	if [[ -e "$d" && ! -e "$d/$marker" ]]; then
		echo "$d exists and was not made by this script. Move it away and run again." >&2
		exit 1
	fi
	rm -rf "$d"
	mkdir -p "$d"
	touch "$d/$marker"
done
cp -r "$here/p/thesithunyein/rep" "$ex/p/thesithunyein/"
cp -r "$here/r/thesithunyein/gild" "$here/r/thesithunyein/builders" "$here/r/thesithunyein/grants" "$ex/r/thesithunyein/"
cd "$GNOROOT/examples"
"$GNO" test "$@" ./gno.land/p/thesithunyein/rep/v0/ ./gno.land/r/thesithunyein/gild/v0/ ./gno.land/r/thesithunyein/builders/v0/ ./gno.land/r/thesithunyein/builders/v1/ ./gno.land/r/thesithunyein/gild/v1/ ./gno.land/r/thesithunyein/builders/v2/ ./gno.land/r/thesithunyein/gild/v2/ ./gno.land/r/thesithunyein/grants/v0/ ./gno.land/r/thesithunyein/builders/v3/

# Run the board and the realms that import it again, as they are deployed on
# mainnet: there gild/v2 starts fresh and does not import the earlier boards.
cp "$here/mainnet/gild/v2/legacy.gno" "$ex/r/thesithunyein/gild/v2/legacy.gno"
echo "--- mainnet build of gild/v2 and the realms that import it"
"$GNO" test "$@" ./gno.land/r/thesithunyein/gild/v2/ ./gno.land/r/thesithunyein/grants/v0/ ./gno.land/r/thesithunyein/builders/v3/
