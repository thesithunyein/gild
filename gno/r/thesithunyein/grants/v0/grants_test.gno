package grants

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	gild "gno.land/r/thesithunyein/gild/v2"
)

// One block is 5 seconds in the test context.
const blocksPerDay = 24 * 720

var (
	grantsAddr = chain.PackageAddress("gno.land/r/thesithunyein/grants/v0")
	gildAddr   = chain.PackageAddress("gno.land/r/thesithunyein/gild/v2")
	posterA    = testutils.TestAddress("posterA")
	posterB    = testutils.TestAddress("posterB")
	funder     = testutils.TestAddress("funder")
)

func reset() {
	grants = avl.Tree{}
	byBuilder = avl.Tree{}
	funders = avl.Tree{}
	nextID = 0
	pool, fundedSum, paidSum = 0, 0, 0
	day, claimsDone = 0, 0
	testing.SetOriginSend(chain.Coins{})
	// The test context does not move sent coins, so fund both realms up front.
	testing.IssueCoins(grantsAddr, chain.Coins{{Denom, 1_000_000_000_000}})
	testing.IssueCoins(gildAddr, chain.Coins{{Denom, 1_000_000_000_000}})
}

func balance(a address) int64 {
	return banker.NewReadonlyBanker().GetCoins(a).AmountOf(Denom)
}

// fund adds amount to the pool as the funder. The test must act as the
// funder already.
func fund(cur realm, amount int64) {
	testing.SetOriginSend(chain.Coins{{Denom, amount}})
	Fund(cross(cur))
	testing.SetOriginSend(chain.Coins{})
}

// TestFund checks that only a single ugnot coin of at least 1 GNOT is accepted.
func TestFund(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(funder))
	for _, sent := range []chain.Coins{{}, {{"foo", 5_000_000}}, {{Denom, MinFund - 1}}, {{Denom, 1_000_000}, {"foo", 1}}} {
		testing.SetOriginSend(sent)
		uassert.AbortsWithMessage(t, cur, ErrFund, func() { Fund(cross(cur)) })
	}
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, 12_000_000)
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, 3_000_000)
	uassert.Equal(t, int64(15_000_000), Pool())
	uassert.True(t, strings.Contains(StatsJSON(), `"pool":15000000,"funded":15000000,"paid":0,"grants":0,"funders":1`), StatsJSON())
}

// TestClaimNeedsTwoVerifiedPosters walks a builder from no record to a paid
// grant. Two payouts from the same poster count once on Gild, so only the
// second poster makes them eligible.
func TestClaimNeedsTwoVerifiedPosters(cur realm, t *testing.T) {
	reset()
	b := testutils.TestAddress("builder1")
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, 20_000_000)

	testing.SetRealm(testing.NewUserRealm(b))
	uassert.AbortsWithMessage(t, cur, ErrNotVerified, func() { Claim(cross(cur), "A Gno SDK") })
	uassert.False(t, Eligible(b))

	// Paid twice by posterA: still one verified poster.
	for i := 0; i < 2; i++ {
		testing.SetRealm(testing.NewUserRealm(posterA))
		testing.SetOriginSend(chain.Coins{{Denom, 5_000_000}})
		id := gild.Post(cross(cur), "Write a test", "", "", "testing", time.Now().Add(48*time.Hour).Unix(), 0, "", "")
		testing.SetOriginSend(chain.Coins{})
		testing.SetRealm(testing.NewUserRealm(b))
		gild.Take(cross(cur), id)
		gild.Submit(cross(cur), id, "https://github.com/example/pull/1")
		testing.SetRealm(testing.NewUserRealm(posterA))
		gild.Approve(cross(cur), id)
	}
	uassert.Equal(t, 1, gild.Verified(b))
	testing.SetRealm(testing.NewUserRealm(b))
	uassert.AbortsWithMessage(t, cur, ErrNotVerified, func() { Claim(cross(cur), "A Gno SDK") })

	// Paid by posterB: two verified posters.
	testing.SetRealm(testing.NewUserRealm(posterB))
	testing.SetOriginSend(chain.Coins{{Denom, 5_000_000}})
	id := gild.Post(cross(cur), "Write docs", "", "", "docs", time.Now().Add(48*time.Hour).Unix(), 0, "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(b))
	gild.Take(cross(cur), id)
	gild.Submit(cross(cur), id, "https://github.com/example/pull/2")
	testing.SetRealm(testing.NewUserRealm(posterB))
	gild.Approve(cross(cur), id)
	uassert.Equal(t, 2, gild.Verified(b))
	uassert.True(t, Eligible(b))
	uassert.True(t, strings.Contains(StatusJSON(b), `"verified":2,"claimed":false,"eligible":true,"canClaimNow":true`), StatusJSON(b))

	before := balance(b)
	testing.SetRealm(testing.NewUserRealm(b))
	Claim(cross(cur), "  A Gno SDK for Gild  ")
	uassert.Equal(t, before+GrantAmount, balance(b))
	uassert.True(t, HasClaimed(b))
	uassert.False(t, Eligible(b))
	uassert.Equal(t, int64(15_000_000), Pool())
	uassert.True(t, strings.Contains(GrantsJSON(0, 10), `"note":"A Gno SDK for Gild"`), GrantsJSON(0, 10))

	uassert.AbortsWithMessage(t, cur, ErrClaimed, func() { Claim(cross(cur), "Again") })
}

// verify gives builder two verified posters on Gild.
func verify(cur realm, builder address) {
	for _, p := range []address{posterA, posterB} {
		testing.SetRealm(testing.NewUserRealm(p))
		testing.SetOriginSend(chain.Coins{{Denom, 5_000_000}})
		id := gild.Post(cross(cur), "Review a realm", "", "", "code", time.Now().Add(48*time.Hour).Unix(), 0, "", "")
		testing.SetOriginSend(chain.Coins{})
		testing.SetRealm(testing.NewUserRealm(builder))
		gild.Take(cross(cur), id)
		gild.Submit(cross(cur), id, "https://github.com/example/pull/3")
		testing.SetRealm(testing.NewUserRealm(p))
		gild.Approve(cross(cur), id)
	}
}

func TestClaimNote(cur realm, t *testing.T) {
	reset()
	b := testutils.TestAddress("builder2")
	verify(cur, b)
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, 10_000_000)
	testing.SetRealm(testing.NewUserRealm(b))
	uassert.AbortsWithMessage(t, cur, ErrNote, func() { Claim(cross(cur), "   ") })
	uassert.AbortsWithMessage(t, cur, ErrNote, func() { Claim(cross(cur), strings.Repeat("x", MaxNote+1)) })
	uassert.AbortsWithMessage(t, cur, ErrNote, func() { Claim(cross(cur), "line\nbreak") })
	Claim(cross(cur), strings.Repeat("x", MaxNote))
	uassert.True(t, HasClaimed(b))
}

func TestClaimNeedsPool(cur realm, t *testing.T) {
	reset()
	b := testutils.TestAddress("builder3")
	verify(cur, b)
	testing.SetRealm(testing.NewUserRealm(b))
	uassert.AbortsWithMessage(t, cur, ErrEmpty, func() { Claim(cross(cur), "A wallet tool") })
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, GrantAmount-1_000_000)
	testing.SetRealm(testing.NewUserRealm(b))
	uassert.AbortsWithMessage(t, cur, ErrEmpty, func() { Claim(cross(cur), "A wallet tool") })
	uassert.True(t, strings.Contains(StatusJSON(b), `"eligible":true,"canClaimNow":false`), StatusJSON(b))
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, 1_000_000)
	testing.SetRealm(testing.NewUserRealm(b))
	Claim(cross(cur), "A wallet tool")
	uassert.Equal(t, int64(0), Pool())
}

// TestDailyLimit checks that at most MaxClaimsPerDay grants go out in one UTC
// day, and that the count resets the next day.
func TestDailyLimit(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, GrantAmount*int64(MaxClaimsPerDay+1))
	builders := []address{}
	for i := 0; i <= MaxClaimsPerDay; i++ {
		b := testutils.TestAddress("daily" + string(rune('a'+i)))
		verify(cur, b)
		builders = append(builders, b)
	}
	// Start at the beginning of a UTC day so the claims below share one day.
	testing.SkipHeights(int64((86400 - time.Now().Unix()%86400) / 5))
	for i := 0; i < MaxClaimsPerDay; i++ {
		testing.SetRealm(testing.NewUserRealm(builders[i]))
		Claim(cross(cur), "Something useful")
	}
	uassert.Equal(t, 0, ClaimsLeftToday())
	last := builders[MaxClaimsPerDay]
	testing.SetRealm(testing.NewUserRealm(last))
	uassert.AbortsWithMessage(t, cur, ErrDailyLimit, func() { Claim(cross(cur), "Something useful") })

	testing.SkipHeights(blocksPerDay)
	uassert.Equal(t, MaxClaimsPerDay, ClaimsLeftToday())
	testing.SetRealm(testing.NewUserRealm(last))
	Claim(cross(cur), "Something useful")
	uassert.Equal(t, int64(0), Pool())
	uassert.Equal(t, MaxClaimsPerDay+1, grants.Size())
}

func TestRender(cur realm, t *testing.T) {
	reset()
	uassert.True(t, strings.Contains(Render(""), "No grants yet."), Render(""))
	uassert.True(t, strings.Contains(Render(""), "gild.HasVerified(address, 2)"), Render(""))
	uassert.True(t, strings.HasPrefix(Render("other"), "# Not found"))

	b := testutils.TestAddress("builder4")
	verify(cur, b)
	testing.SetRealm(testing.NewUserRealm(funder))
	fund(cur, 10_000_000)
	testing.SetRealm(testing.NewUserRealm(b))
	Claim(cross(cur), "A [link](evil) | table breaker")
	out := Render("")
	uassert.True(t, strings.Contains(out, `A \[link\]\(evil\) \| table breaker`), out)
	uassert.True(t, strings.Contains(out, "| 5 GNOT | 5 GNOT | 1 |"), out)
	uassert.True(t, strings.Contains(out, "/gild/v2:u/"+b.String()), out)
}

func TestJSONStr(t *testing.T) {
	uassert.Equal(t, `"a\"b\u003cc\u003e"`, jsonStr(`a"b<c>`))
}
