package builders

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/thesithunyein/gild/v0"
)

var (
	poster = testutils.TestAddress("poster")
	doer   = testutils.TestAddress("doer")
	other  = testutils.TestAddress("other")
)

func reset() { entries = avl.Tree{} }

func TestJoinNeedsPaidWork(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNoProof, func() { Join(cross(cur), "I write Gno", "") })
	uassert.False(t, IsListed(other))
}

func TestJoinAfterPaidTask(cur realm, t *testing.T) {
	reset()
	gildPkg := chain.PackageAddress("gno.land/r/thesithunyein/gild/v0")
	testing.IssueCoins(gildPkg, chain.Coins{{gild.Denom, 1_000_000_000}})

	// Finish one paid task on Gild: post, take, send work, approve.
	testing.SetRealm(testing.NewUserRealm(poster))
	testing.SetOriginSend(chain.Coins{{gild.Denom, 2_000_000}})
	id := gild.Post(cross(cur), "Fix a typo", "", "", "docs", time.Now().Add(48*time.Hour).Unix())
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(doer))
	gild.Take(cross(cur), id)
	gild.Submit(cross(cur), id, "https://github.com/example/pull/1")
	testing.SetRealm(testing.NewUserRealm(poster))
	gild.Approve(cross(cur), id)
	uassert.True(t, gild.HasCompleted(doer, 1))

	// The poster paid but did no work, so they still cannot join.
	uassert.AbortsWithMessage(t, cur, ErrNoProof, func() { Join(cross(cur), "I post tasks", "") })

	testing.SetRealm(testing.NewUserRealm(doer))
	Join(cross(cur), "Gno realms and tests", "https://github.com/example")
	uassert.True(t, IsListed(doer))
	uassert.Equal(t, 1, Size())

	js := BuildersJSON(0, 10)
	uassert.True(t, strings.Contains(js, `"completed":1`), js)
	uassert.True(t, strings.Contains(js, `"earned":2000000`), js)
	uassert.True(t, strings.Contains(js, `"pitch":"Gno realms and tests"`), js)

	out := Render("")
	uassert.True(t, strings.Contains(out, "Gno realms and tests"), out)
	uassert.True(t, strings.Contains(out, "2 GNOT"), out)

	// Joining again updates the entry instead of adding a second one.
	Join(cross(cur), "Gno realms, tests and docs", "")
	uassert.Equal(t, 1, Size())
	uassert.True(t, strings.Contains(BuildersJSON(0, 10), "tests and docs"))

	Leave(cross(cur))
	uassert.False(t, IsListed(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotIn, func() { Leave(cross(cur)) })
}

func TestValidation(cur realm, t *testing.T) {
	uassert.True(t, isLink("https://example.com/a"))
	uassert.False(t, isLink("http://example.com"))
	uassert.False(t, isLink("https://"))
	uassert.False(t, isLink("https://a.com/x y"))
	uassert.False(t, isLink("https://a.com/(x)"))
	uassert.True(t, hasControl("a\nb"))
	uassert.False(t, hasControl("plain text"))
	uassert.Equal(t, "\\[x\\]\\(y\\)", mdText("[x](y)"))
	uassert.Equal(t, `"a\u003cb\"c"`, jsonStr(`a<b"c`))
	uassert.Equal(t, "2.5 GNOT", gnot(2_500_000))
	uassert.Equal(t, "0.000001 GNOT", gnot(1))
}
