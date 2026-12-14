package gild

// Work paid on the earlier boards (gild/v0 and gild/v1) still counts on this
// board's record. This is the testnet version of this file. On mainnet, where
// Gild starts fresh, deploy.ps1 and deploy.sh replace it with
// gno/mainnet/gild/v2/legacy.gno, which returns zero and imports nothing.

import legacy "gno.land/r/thesithunyein/gild/v1"

// legacyCompleted returns the tasks addr finished on the earlier boards.
func legacyCompleted(addr address) int { return legacy.Completed(addr) }

// legacyEarned returns what addr earned on the earlier boards, in Denom.
func legacyEarned(addr address) int64 { return legacy.Earned(addr) }
