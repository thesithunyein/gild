package builders

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/thesithunyein/gild/v2"
)

var (
	poster = testutils.TestAddress("poster")
	doer   = testutils.TestAddress("doer")
	other  = testutils.TestAddress("other")
)

func reset() { entries = avl.Tree{} }

// finishTask gives doer one paid Gild task worth 2 GNOT.
func finishTask(cur realm) {
	gildPkg := chain.PackageAddress("gno.land/r/thesithunyein/gild/v2")
	testing.IssueCoins(gildPkg, chain.Coins{{gild.Denom, 1_000_000_000}})
	testing.SetRealm(testing.NewUserRealm(poster))
	testing.SetOriginSend(chain.Coins{{gild.Denom, 2_000_000}})
	id := gild.Post(cross(cur), "Fix a typo", "", "", "docs", time.Now().Add(48*time.Hour).Unix(), 0, "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(doer))
	gild.Take(cross(cur), id)
	gild.Submit(cross(cur), id, "https://github.com/example/pull/1")
	testing.SetRealm(testing.NewUserRealm(poster))
	gild.Approve(cross(cur), id)
}

func TestNeedsPaidWork(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNoProof, func() {
		SetProfile(cross(cur), "Ann", "I write Gno", "", "", "", "", "", true)
	})
	uassert.False(t, IsListed(other))
	uassert.Equal(t, "null", ProfileJSON(other))
}

func TestProfileLifecycle(cur realm, t *testing.T) {
	reset()
	finishTask(cur)

	// The poster paid but did no work, so they still cannot join.
	uassert.AbortsWithMessage(t, cur, ErrNoProof, func() {
		SetProfile(cross(cur), "Pat", "I post tasks", "", "", "", "", "", false)
	})

	testing.SetRealm(testing.NewUserRealm(doer))
	SetProfile(cross(cur), "  Dee  ", "Gno realms and tests", "Line one\r\nLine two", "Go, gno , GO, docs", "https://dee.dev", "@dee-dev", "@dee_x", true)
	uassert.True(t, IsListed(doer))
	uassert.Equal(t, 1, Size())

	js := ProfileJSON(doer)
	for _, want := range []string{
		`"name":"Dee"`, `"headline":"Gno realms and tests"`, `"bio":"Line one\u000aLine two"`,
		`"skills":["go","gno","docs"]`, `"website":"https://dee.dev"`, `"github":"dee-dev"`,
		`"x":"dee_x"`, `"open":true`, `"completed":1`, `"earned":2000000`,
	} {
		uassert.True(t, strings.Contains(js, want), want+" in "+js)
	}
	uassert.True(t, strings.Contains(BuildersJSON(0, 10), `"total":1`))

	out := Render("")
	uassert.True(t, strings.Contains(out, "Dee"), out)
	uassert.True(t, strings.Contains(out, "2 GNOT"), out)
	page := Render("u/" + doer.String())
	uassert.True(t, strings.Contains(page, "# Dee"), page)
	uassert.True(t, strings.Contains(page, "https://github.com/dee-dev"), page)
	uassert.True(t, strings.Contains(Render("u/"+other.String()), "Not listed"))

	// Updating keeps one entry and the original join time.
	joined := ProfileJSON(doer)[strings.Index(ProfileJSON(doer), `"joinedAt"`):]
	joined = joined[:strings.Index(joined, ",")]
	SetProfile(cross(cur), "Dee", "Now also docs", "", "", "", "", "", false)
	uassert.Equal(t, 1, Size())
	js = ProfileJSON(doer)
	uassert.True(t, strings.Contains(js, `"headline":"Now also docs"`), js)
	uassert.True(t, strings.Contains(js, `"skills":[]`), js)
	uassert.True(t, strings.Contains(js, `"open":false`), js)
	uassert.True(t, strings.Contains(js, joined), js)

	SetOpen(cross(cur), true)
	uassert.True(t, strings.Contains(ProfileJSON(doer), `"open":true`))

	// Bad input is refused and changes nothing.
	uassert.AbortsWithMessage(t, cur, ErrName, func() { SetProfile(cross(cur), "", "h", "", "", "", "", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrHeadline, func() { SetProfile(cross(cur), "Dee", "", "", "", "", "", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrBio, func() { SetProfile(cross(cur), "Dee", "h", strings.Repeat("a", 601), "", "", "", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrSkills, func() { SetProfile(cross(cur), "Dee", "h", "", "a,b,c,d,e,f,g", "", "", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrSkills, func() { SetProfile(cross(cur), "Dee", "h", "", "<b>", "", "", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrWebsite, func() { SetProfile(cross(cur), "Dee", "h", "", "", "http://x.com", "", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrGitHub, func() { SetProfile(cross(cur), "Dee", "h", "", "", "", "a/b", "", true) })
	uassert.AbortsWithMessage(t, cur, ErrX, func() { SetProfile(cross(cur), "Dee", "h", "", "", "", "", "way_too_long_handle", true) })
	uassert.True(t, strings.Contains(ProfileJSON(doer), `"headline":"Now also docs"`))

	// Someone else cannot touch it.
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNotIn, func() { SetOpen(cross(cur), false) })
	uassert.AbortsWithMessage(t, cur, ErrNotIn, func() { Leave(cross(cur)) })
	uassert.True(t, IsListed(doer))

	testing.SetRealm(testing.NewUserRealm(doer))
	Leave(cross(cur))
	uassert.False(t, IsListed(doer))
	uassert.True(t, gild.HasCompleted(doer, 1))
	uassert.AbortsWithMessage(t, cur, ErrNotIn, func() { Leave(cross(cur)) })
}

func TestValidation(cur realm, t *testing.T) {
	tags, ok := parseSkills(" Rust, rust,, C++ , c# ")
	uassert.True(t, ok)
	uassert.Equal(t, "rust|c++|c#", strings.Join(tags, "|"))
	_, ok = parseSkills(strings.Repeat("a", 25))
	uassert.False(t, ok)
	uassert.True(t, isGitHub("octo-cat"))
	uassert.False(t, isGitHub("-octo"))
	uassert.True(t, isX("gno_land"))
	uassert.False(t, isX("gno.land"))
	uassert.True(t, isLink("https://example.com/a"))
	uassert.False(t, isLink("https://a.com/(x)"))
	uassert.Equal(t, `"a\u003cb\"c"`, jsonStr(`a<b"c`))
	uassert.Equal(t, "2.5 GNOT", gnot(2_500_000))
}
