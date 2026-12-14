#!/usr/bin/env bash
# Deploy Gild to a Gno.land network under your address namespace.
#
# Custom namespaces (gno.land/r/<name>) are not open yet, so the source path
# gno.land/{p,r}/thesithunyein/... is rewritten to gno.land/{p,r}/<ADDR>/...
#
# Usage:
#   KEY=<gnokey key name> ADDR=<that key's g1 address> ./deploy.sh
#
# Mainnet: NETWORK=mainnet deploys rep, gild/v2, grants/v0 and builders/v3 to
# gnoland-1. Gild starts fresh there, so gild/v2 is uploaded with
# mainnet/gild/v2/legacy.gno, which does not import the earlier boards.
# Mainnet paths are permanent.
#
# Optional:
#   NETWORK      testnet (default) or mainnet
#   CHAINID      default onyx-1 (gnoland-1 on mainnet)
#   REMOTE       default https://rpc.onyx.testnets.gno.land:443
#   GAS_WANTED   default 50000000
#   GAS_FEE      default 1000000ugnot   (check: gnokey query auth/gasprice -remote $REMOTE)
#   MAX_DEPOSIT  default 100000000ugnot (storage deposit cap, 100 ugnot per byte)
#   DRY_RUN=1    print the commands without running them
set -euo pipefail

: "${KEY:?set KEY to your gnokey key name}"
: "${ADDR:?set ADDR to your g1 address}"
NETWORK="${NETWORK:-testnet}"
if [[ "$NETWORK" == "mainnet" ]]; then
	CHAINID="${CHAINID:-gnoland-1}"
	REMOTE="${REMOTE:-https://rpc.gno.land:443}"
else
	CHAINID="${CHAINID:-onyx-1}"
	REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
fi
GAS_WANTED="${GAS_WANTED:-50000000}"
GAS_FEE="${GAS_FEE:-1000000ugnot}"
MAX_DEPOSIT="${MAX_DEPOSIT:-100000000ugnot}"

if [[ ! "$ADDR" =~ ^g1[0-9a-z]{38}$ ]]; then
	echo "ADDR does not look like a g1 address: $ADDR" >&2
	exit 1
fi

here="$(cd "$(dirname "$0")" && pwd)"
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT

for kind in p r; do
	mkdir -p "$build/$kind"
	cp -r "$here/$kind/thesithunyein" "$build/$kind/$ADDR"
done
# Rewrite the namespace in code and module files; leave tests out of the upload.
grep -rl "thesithunyein" "$build" | xargs sed -i "s#gno.land/p/thesithunyein/#gno.land/p/$ADDR/#g; s#gno.land/r/thesithunyein/#gno.land/r/$ADDR/#g"
find "$build" -name '*_test.gno' -delete
if [[ "$NETWORK" == "mainnet" ]]; then
	# Gild starts fresh on mainnet: gild/v2 must not import the earlier boards.
	cp "$here/mainnet/gild/v2/legacy.gno" "$build/r/$ADDR/gild/v2/legacy.gno"
	rm -rf "$build/r/$ADDR/gild/v0" "$build/r/$ADDR/gild/v1" "$build/r/$ADDR/builders/v0" "$build/r/$ADDR/builders/v1" "$build/r/$ADDR/builders/v2"
fi

run() {
	echo "+ $*"
	if [[ "${DRY_RUN:-}" != "1" ]]; then "$@"; fi
}

deploy() {
	local pkgpath="$1" dir="$2"
	run gnokey maketx addpkg \
		-pkgpath "$pkgpath" \
		-pkgdir "$dir" \
		-gas-fee "$GAS_FEE" \
		-gas-wanted "$GAS_WANTED" \
		-max-deposit "$MAX_DEPOSIT" \
		-broadcast \
		-chainid "$CHAINID" \
		-remote "$REMOTE" \
		"$KEY"
}

# The package first: the realm imports it.
# In import order: gild imports rep, builders imports gild.
# ONLY="board directory" deploys just those parts
# (rep, gild, builders, profiles, board = gild/v1, directory = builders/v2,
# board2 = gild/v2: disputes, arbiters and the verified record,
# grants = grants/v0: builder grants gated on the Gild record,
# directory3 = builders/v3: profiles reading work from every board via gild/v2).
if [[ "$NETWORK" == "mainnet" ]]; then
	ONLY="${ONLY:-rep board2 grants directory3}"
	for part in gild builders profiles board directory; do
		if [[ " $ONLY " == *" $part "* ]]; then
			echo "On mainnet Gild starts fresh; $part is testnet only." >&2
			exit 1
		fi
	done
	echo "Deploying to MAINNET ($CHAINID). Package paths are permanent." >&2
else
	ONLY="${ONLY:-rep gild builders profiles board directory board2 grants directory3}"
fi
case " $ONLY " in *" rep "*) deploy "gno.land/p/$ADDR/rep/v0" "$build/p/$ADDR/rep/v0" ;; esac
case " $ONLY " in *" gild "*) deploy "gno.land/r/$ADDR/gild/v0" "$build/r/$ADDR/gild/v0" ;; esac
case " $ONLY " in *" builders "*) deploy "gno.land/r/$ADDR/builders/v0" "$build/r/$ADDR/builders/v0" ;; esac
case " $ONLY " in *" profiles "*) deploy "gno.land/r/$ADDR/builders/v1" "$build/r/$ADDR/builders/v1" ;; esac
case " $ONLY " in *" board "*) deploy "gno.land/r/$ADDR/gild/v1" "$build/r/$ADDR/gild/v1" ;; esac
case " $ONLY " in *" directory "*) deploy "gno.land/r/$ADDR/builders/v2" "$build/r/$ADDR/builders/v2" ;; esac
case " $ONLY " in *" board2 "*) deploy "gno.land/r/$ADDR/gild/v2" "$build/r/$ADDR/gild/v2" ;; esac
case " $ONLY " in *" grants "*) deploy "gno.land/r/$ADDR/grants/v0" "$build/r/$ADDR/grants/v0" ;; esac
case " $ONLY " in *" directory3 "*) deploy "gno.land/r/$ADDR/builders/v3" "$build/r/$ADDR/builders/v3" ;; esac

echo
echo "Done. Latest board: gno.land/r/$ADDR/gild/v2"
case "$CHAINID" in
onyx-1) echo "Open it: https://onyx.testnets.gno.land/r/$ADDR/gild/v2" ;;
esac
