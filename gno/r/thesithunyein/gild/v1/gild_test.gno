package gild

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/p/thesithunyein/rep/v0"
)

const reward int64 = 5_000_000 // 5 GNOT

// One block is 5 seconds in the test context.
const (
	blocksPerHour = 720
	blocksPerDay  = 24 * blocksPerHour
)

var (
	pkgAddr = chain.PackageAddress("gno.land/r/thesithunyein/gild/v1")
	poster  = testutils.TestAddress("poster")
	doer    = testutils.TestAddress("doer")
	other   = testutils.TestAddress("other")
)

func reset() {
	tasks = avl.Tree{}
	openTasks = avl.Tree{}
	byPoster = avl.Tree{}
	byDoer = avl.Tree{}
	byInvite = avl.Tree{}
	nextID = 0
	book = rep.NewBook(20)
	lockedTotal = 0
	paidTotal = 0
	testing.SetOriginSend(chain.Coins{})
	// The test context does not move sent coins, so fund the realm up front.
	testing.IssueCoins(pkgAddr, chain.Coins{{Denom, 1_000_000_000_000}})
}

func balance(addr address) int64 {
	return banker.NewReadonlyBanker().GetCoins(addr).AmountOf(Denom)
}

// post creates a task with a deadline `hours` from now. The calling test must
// already act as the poster: testing.SetRealm only applies in the test's own
// frame.
func post(t *testing.T, rlm realm, hours int) int64 {
	t.Helper()
	testing.SetOriginSend(chain.Coins{{Denom, reward}})
	id := Post(cross(rlm), "Write a guide to avl trees", "One working example.", "Under 1500 words.", "docs", time.Now().Add(time.Duration(hours)*time.Hour).Unix(), 0, "")
	testing.SetOriginSend(chain.Coins{})
	return id
}

// takeAndSubmit takes a task and sends work. The calling test must already act
// as the doer.
func takeAndSubmit(t *testing.T, rlm realm, id int64) {
	t.Helper()
	Take(cross(rlm), id)
	Submit(cross(rlm), id, "https://github.com/example/pr/1")
}

func task(id int64) *Task { return mustGet(id) }

// ---- Post ----

func TestPostLocksReward(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)

	uassert.Equal(t, int64(1), id)
	tk := task(id)
	uassert.Equal(t, poster, tk.Poster)
	uassert.Equal(t, reward, tk.Reward)
	uassert.Equal(t, StatusOpen.String(), tk.Status.String())
	uassert.Equal(t, "docs", tk.Category)
	uassert.Equal(t, 1, openTasks.Size())
	uassert.Equal(t, reward, lockedTotal)

	testing.SetRealm(testing.NewUserRealm(poster))
	id2 := post(t, cur, 48)
	uassert.Equal(t, int64(2), id2)
	uassert.Equal(t, 2*reward, lockedTotal)
}

func TestPostTrimsText(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	testing.SetOriginSend(chain.Coins{{Denom, reward}})
	id := Post(cross(cur), "   Fix the docs   ", "  d  ", "  x  ", "docs", time.Now().Add(2*time.Hour).Unix(), 0, "")
	uassert.Equal(t, "Fix the docs", task(id).Title)
	uassert.Equal(t, "d", task(id).Details)
	uassert.Equal(t, "x", task(id).Done)
}

func TestPostRejects(cur realm, t *testing.T) {
	soon := time.Now().Add(48 * time.Hour).Unix()
	cases := []struct {
		name     string
		send     chain.Coins
		title    string
		category string
		deadline int64
		msg      string
	}{
		{"no coins", chain.Coins{}, "Valid title", "docs", soon, ErrReward},
		{"wrong denom", chain.Coins{{"uatom", reward}}, "Valid title", "docs", soon, ErrReward},
		{"two coins", chain.Coins{{Denom, reward}, {"uatom", 1}}, "Valid title", "docs", soon, ErrReward},
		{"too small", chain.Coins{{Denom, MinReward - 1}}, "Valid title", "docs", soon, ErrRewardRange},
		{"title too short", chain.Coins{{Denom, reward}}, "ab", "docs", soon, ErrTitle},
		{"title too long", chain.Coins{{Denom, reward}}, strings.Repeat("a", MaxTitle+1), "docs", soon, ErrTitle},
		{"title control char", chain.Coins{{Denom, reward}}, "bad\x00title", "docs", soon, ErrTitle},
		{"bad category", chain.Coins{{Denom, reward}}, "Valid title", "memes", soon, ErrCategory},
		{"deadline too soon", chain.Coins{{Denom, reward}}, "Valid title", "docs", time.Now().Add(30 * time.Minute).Unix(), ErrDeadline},
		{"deadline in past", chain.Coins{{Denom, reward}}, "Valid title", "docs", time.Now().Add(-time.Hour).Unix(), ErrDeadline},
		{"deadline too far", chain.Coins{{Denom, reward}}, "Valid title", "docs", time.Now().Add(MaxDeadline + time.Hour).Unix(), ErrDeadline},
	}
	// No t.Run here: testing.SetRealm only applies in the test's own frame.
	for _, c := range cases {
		reset()
		testing.SetRealm(testing.NewUserRealm(poster))
		testing.SetOriginSend(c.send)
		uassert.AbortsWithMessage(t, cur, c.msg, func() {
			Post(cross(cur), c.title, "", "", c.category, c.deadline, 0, "")
		}, c.name)
		uassert.Equal(t, 0, tasks.Size(), c.name)
		uassert.Equal(t, int64(0), lockedTotal, c.name)
	}
}

func TestPostRejectsCallsFromOtherRealms(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/someone/proxy"))
	testing.SetOriginSend(chain.Coins{{Denom, reward}})
	uassert.AbortsWithMessage(t, cur, ErrUserCallOnly, func() {
		Post(cross(cur), "Valid title", "", "", "docs", time.Now().Add(48*time.Hour).Unix(), 0, "")
	})
}

// ---- Full flows ----

func TestApproveFlowPaysDoer(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)
	uassert.Equal(t, StatusInReview.String(), task(id).Status.String())
	uassert.Equal(t, 0, openTasks.Size())

	before := balance(doer)
	testing.SetRealm(testing.NewUserRealm(poster))
	Approve(cross(cur), id)

	tk := task(id)
	uassert.Equal(t, StatusPaid.String(), tk.Status.String())
	uassert.Equal(t, "approval", tk.PaidBy)
	uassert.Equal(t, before+reward, balance(doer))
	uassert.Equal(t, int64(0), lockedTotal)
	uassert.Equal(t, reward, paidTotal)
	uassert.Equal(t, 1, Completed(doer))
	uassert.Equal(t, reward, Earned(doer))
	uassert.True(t, HasCompleted(doer, 1))
	uassert.Equal(t, 0, Completed(poster))
}

func TestClaimAfterSilence(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)

	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrTooEarly, func() { ClaimAfterSilence(cross(cur), id) })

	testing.SkipHeights(7*blocksPerDay - 1)
	uassert.AbortsWithMessage(t, cur, ErrTooEarly, func() { ClaimAfterSilence(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(other))
	testing.SkipHeights(1)
	uassert.AbortsWithMessage(t, cur, ErrNotDoer, func() { ClaimAfterSilence(cross(cur), id) })

	before := balance(doer)
	testing.SetRealm(testing.NewUserRealm(doer))
	ClaimAfterSilence(cross(cur), id)
	uassert.Equal(t, StatusPaid.String(), task(id).Status.String())
	uassert.Equal(t, "silence", task(id).PaidBy)
	uassert.Equal(t, before+reward, balance(doer))
	uassert.Equal(t, 1, Completed(doer))

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrNotInReview, func() { Approve(cross(cur), id) })
	uassert.AbortsWithMessage(t, cur, ErrCannotCancel, func() { Cancel(cross(cur), id) })
}

// ---- Take ----

func TestTakeRules(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 2)

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrOwnTask, func() { Take(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)
	uassert.Equal(t, doer, task(id).Doer)

	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNotOpen, func() { Take(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(poster))
	id2 := post(t, cur, 2)
	testing.SkipHeights(2 * blocksPerHour)
	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrPastDeadline, func() { Take(cross(cur), id2) })
}

func TestUnknownTask(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotFound, func() { Take(cross(cur), 99) })
	uassert.AbortsWithMessage(t, cur, ErrNotFound, func() { Take(cross(cur), 0) })
	uassert.AbortsWithMessage(t, cur, ErrNotFound, func() { Take(cross(cur), -1) })
}

// ---- Release ----

func TestReleaseReopensTask(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)

	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotDoer, func() { Release(cross(cur), id) })
	Take(cross(cur), id)

	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNotDoer, func() { Release(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(doer))
	Release(cross(cur), id)
	tk := task(id)
	uassert.Equal(t, StatusOpen.String(), tk.Status.String())
	uassert.Equal(t, address(""), tk.Doer)
	uassert.Equal(t, 1, openTasks.Size())
	uassert.Equal(t, `{"total":0,"items":[]}`, DoerTasksJSON(doer, 0, 10))

	testing.SetRealm(testing.NewUserRealm(other))
	Take(cross(cur), id)
	uassert.Equal(t, other, task(id).Doer)
}

func TestReleaseClearsChangeRequest(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)
	testing.SetRealm(testing.NewUserRealm(poster))
	RequestChanges(cross(cur), id, "More detail.")

	testing.SetRealm(testing.NewUserRealm(doer))
	Release(cross(cur), id)
	tk := task(id)
	uassert.False(t, tk.ChangesAsked)
	uassert.Equal(t, "", tk.ChangesNote)
	uassert.Equal(t, "", tk.WorkURL)
}

func TestCannotReleaseAfterSubmit(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)
	uassert.AbortsWithMessage(t, cur, ErrNotTaken, func() { Release(cross(cur), id) })
}

// ---- Submit ----

func TestSubmitRules(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)

	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotDoer, func() { Submit(cross(cur), id, "https://x.dev/a") })
	Take(cross(cur), id)

	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNotDoer, func() { Submit(cross(cur), id, "https://x.dev/a") })

	testing.SetRealm(testing.NewUserRealm(doer))
	for _, bad := range []string{"", "http://x.dev/a", "https://", "https://x.dev/a b", "javascript:alert(1)", "https://x.dev/\"><b>", "https://" + strings.Repeat("a", MaxURL)} {
		uassert.AbortsWithMessage(t, cur, ErrURL, func() { Submit(cross(cur), id, bad) })
	}
	Submit(cross(cur), id, "  https://x.dev/a  ")
	uassert.Equal(t, "https://x.dev/a", task(id).WorkURL)
	uassert.AbortsWithMessage(t, cur, ErrNotTaken, func() { Submit(cross(cur), id, "https://x.dev/b") })
}

// ---- Approve ----

func TestApproveRules(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrNotInReview, func() { Approve(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(doer))
	Submit(cross(cur), id, "https://x.dev/a")
	uassert.AbortsWithMessage(t, cur, ErrNotPoster, func() { Approve(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNotPoster, func() { Approve(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(poster))
	Approve(cross(cur), id)
	before := balance(doer)
	uassert.AbortsWithMessage(t, cur, ErrNotInReview, func() { Approve(cross(cur), id) })
	uassert.Equal(t, before, balance(doer))
	uassert.Equal(t, 1, Completed(doer))
}

// ---- Request changes ----

func TestRequestChangesOnlyOnce(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)

	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotPoster, func() { RequestChanges(cross(cur), id, "x") })

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrNote, func() { RequestChanges(cross(cur), id, "   ") })
	RequestChanges(cross(cur), id, "Please add an example.")
	tk := task(id)
	uassert.Equal(t, StatusTaken.String(), tk.Status.String())
	uassert.True(t, tk.ChangesAsked)
	uassert.Equal(t, "Please add an example.", tk.ChangesNote)
	uassert.True(t, tk.SubmittedAt.IsZero())

	testing.SetRealm(testing.NewUserRealm(doer))
	Submit(cross(cur), id, "https://x.dev/v2")

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrChangesUsed, func() { RequestChanges(cross(cur), id, "again") })
	Approve(cross(cur), id)
	uassert.Equal(t, StatusPaid.String(), task(id).Status.String())
}

func TestRequestChangesGivesDoerTime(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 2) // deadline in 2 hours
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)
	testing.SkipHeights(blocksPerHour)

	testing.SetRealm(testing.NewUserRealm(poster))
	RequestChanges(cross(cur), id, "Fix the typo.")
	uassert.False(t, task(id).Deadline.Before(time.Now().Add(ChangesExtension)))

	// Past the original deadline, the poster still cannot take the money back.
	testing.SkipHeights(2 * blocksPerHour)
	uassert.AbortsWithMessage(t, cur, ErrDoerHasTime, func() { Cancel(cross(cur), id) })
}

func TestRequestChangesKeepsLaterDeadline(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 30*24)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)
	dl := task(id).Deadline
	testing.SetRealm(testing.NewUserRealm(poster))
	RequestChanges(cross(cur), id, "Small fix.")
	uassert.True(t, task(id).Deadline.Equal(dl))
}

// ---- Cancel ----

func TestCancelOpenTaskRefunds(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 48)

	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrNotPoster, func() { Cancel(cross(cur), id) })

	before := balance(poster)
	testing.SetRealm(testing.NewUserRealm(poster))
	Cancel(cross(cur), id)
	uassert.Equal(t, StatusRefunded.String(), task(id).Status.String())
	uassert.Equal(t, before+reward, balance(poster))
	uassert.Equal(t, 0, openTasks.Size())
	uassert.Equal(t, int64(0), lockedTotal)

	uassert.AbortsWithMessage(t, cur, ErrCannotCancel, func() { Cancel(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotOpen, func() { Take(cross(cur), id) })
}

func TestCancelTakenTaskOnlyAfterDeadline(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 2)
	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrDoerHasTime, func() { Cancel(cross(cur), id) })

	testing.SkipHeights(2 * blocksPerHour)
	before := balance(poster)
	Cancel(cross(cur), id)
	uassert.Equal(t, StatusRefunded.String(), task(id).Status.String())
	uassert.Equal(t, before+reward, balance(poster))

	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNotTaken, func() { Submit(cross(cur), id, "https://x.dev/late") })
}

func TestCannotCancelAfterWorkIsSent(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := post(t, cur, 2)
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, id)
	testing.SkipHeights(3 * blocksPerHour) // past the deadline

	testing.SetRealm(testing.NewUserRealm(poster))
	uassert.AbortsWithMessage(t, cur, ErrCannotCancel, func() { Cancel(cross(cur), id) })
	uassert.Equal(t, StatusInReview.String(), task(id).Status.String())
}

// ---- Totals stay consistent ----

func TestTotalsAcrossFlows(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	a := post(t, cur, 48) // paid
	testing.SetRealm(testing.NewUserRealm(poster))
	b := post(t, cur, 48) // refunded
	testing.SetRealm(testing.NewUserRealm(poster))
	c := post(t, cur, 48) // stays open
	testing.SetRealm(testing.NewUserRealm(doer))
	takeAndSubmit(t, cur, a)
	testing.SetRealm(testing.NewUserRealm(poster))
	Approve(cross(cur), a)
	Cancel(cross(cur), b)

	uassert.Equal(t, reward, lockedTotal)
	uassert.Equal(t, reward, paidTotal)
	uassert.Equal(t, 1, openTasks.Size())
	uassert.Equal(t, StatusOpen.String(), task(c).Status.String())
	uassert.Equal(t, `{"open":1,"tasks":3,"locked":5000000,"paid":5000000,"completed":1,"builders":2,"denom":"ugnot"}`, StatsJSON())
}

// ---- Read views ----

func TestJSONViews(cur realm, t *testing.T) {
	reset()
	uassert.Equal(t, "null", TaskJSON(1))
	uassert.Equal(t, `{"total":0,"items":[]}`, TasksJSON("open", 0, 10))
	uassert.Equal(t, `{"total":0,"items":[]}`, TasksJSON("bogus", 0, 10))

	testing.SetRealm(testing.NewUserRealm(poster))
	testing.SetOriginSend(chain.Coins{{Denom, reward}})
	id := Post(cross(cur), `Say "hi" <b>`, "line1\nline2", "", "code", time.Now().Add(48*time.Hour).Unix(), 0, "")
	testing.SetRealm(testing.NewUserRealm(poster))
	post(t, cur, 48)
	testing.SetRealm(testing.NewUserRealm(poster))
	post(t, cur, 48)

	js := TaskJSON(id)
	uassert.True(t, strings.Contains(js, `"title":"Say \"hi\" \u003cb\u003e"`), js)
	uassert.True(t, strings.Contains(js, `"details":"line1\nline2"`), js)
	uassert.True(t, strings.Contains(js, `"status":"open"`), js)
	uassert.True(t, strings.Contains(js, `"claimableAt":0`), js)

	all := TasksJSON("all", 0, 2)
	uassert.True(t, strings.HasPrefix(all, `{"total":3,"items":[{"id":3,`), all)
	uassert.Equal(t, 2, strings.Count(all, `"id":`))
	uassert.True(t, strings.Contains(TasksJSON("all", 2, 2), `"id":1,`))

	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)
	uassert.True(t, strings.HasPrefix(TasksJSON("open", 0, 10), `{"total":2,`))
	uassert.True(t, strings.HasPrefix(DoerTasksJSON(doer, 0, 10), `{"total":1,"items":[{"id":1,`))
	uassert.True(t, strings.HasPrefix(PosterTasksJSON(poster, 0, 10), `{"total":3,`))
	uassert.Equal(t, `{"total":0,"items":[]}`, PosterTasksJSON(other, 0, 10))

	Submit(cross(cur), id, "https://x.dev/a")
	uassert.False(t, strings.Contains(TaskJSON(id), `"claimableAt":0`))

	testing.SetRealm(testing.NewUserRealm(poster))
	Approve(cross(cur), id)
	pj := ProfileJSON(doer)
	uassert.True(t, strings.HasPrefix(pj, `{"address":"`+doer.String()+`","completed":1,"earned":5000000,"posted":0,"spent":0,"recent":[{"taskId":"`), pj)
}

func TestPageLimits(cur realm, t *testing.T) {
	reset()
	for i := 0; i < MaxPage+5; i++ {
		testing.SetRealm(testing.NewUserRealm(poster))
		post(t, cur, 48)
	}
	uassert.Equal(t, MaxPage, strings.Count(TasksJSON("all", 0, 1000), `"id":`))
	uassert.Equal(t, MaxPage, strings.Count(TasksJSON("all", -3, 0), `"id":`))
	uassert.Equal(t, 5, strings.Count(TasksJSON("all", MaxPage, MaxPage), `"id":`))
}

func TestRender(cur realm, t *testing.T) {
	reset()
	uassert.True(t, strings.Contains(Render(""), "No open tasks right now."))

	testing.SetRealm(testing.NewUserRealm(poster))
	testing.SetOriginSend(chain.Coins{{Denom, 1_500_000}})
	id := Post(cross(cur), "Fix [link](evil) **now**", "", "", "docs", time.Now().Add(48*time.Hour).Unix(), 0, "")

	home := Render("")
	uassert.True(t, strings.Contains(home, `Fix \[link\]\(evil\) \*\*now\*\*`), home)
	uassert.True(t, strings.Contains(home, "1.5 GNOT"), home)
	uassert.True(t, strings.Contains(home, "]("+webPath+":task/1)"), home)
	uassert.True(t, strings.HasPrefix(webPath, "/r/"), webPath)

	page := Render("task/1")
	uassert.True(t, strings.Contains(page, "| Status | Open |"), page)
	uassert.True(t, strings.Contains(page, ":u/"+poster.String()+")"), page)

	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)
	Submit(cross(cur), id, "https://x.dev/a")
	testing.SetRealm(testing.NewUserRealm(poster))
	Approve(cross(cur), id)
	uassert.True(t, strings.Contains(Render("u/"+doer.String()), "| 1 | 1.5 GNOT |"), Render("u/"+doer.String()))

	for _, p := range []string{"task/0", "task/abc", "task/99", "u/nope", "other"} {
		uassert.True(t, strings.HasPrefix(Render(p), "# Not found"), p)
	}
}

// ---- Helpers ----

func TestGnotFormat(t *testing.T) {
	uassert.Equal(t, "0 GNOT", gnot(0))
	uassert.Equal(t, "1 GNOT", gnot(1_000_000))
	uassert.Equal(t, "1.5 GNOT", gnot(1_500_000))
	uassert.Equal(t, "0.000001 GNOT", gnot(1))
	uassert.Equal(t, "12.34 GNOT", gnot(12_340_000))
}

func TestJSONStr(t *testing.T) {
	uassert.Equal(t, `"plain"`, jsonStr("plain"))
	uassert.Equal(t, `"a\"b\\c"`, jsonStr(`a"b\c`))
	uassert.Equal(t, `"\u003cscript\u003e \u0026"`, jsonStr("<script> &"))
	uassert.Equal(t, `"\u0001\u2028"`, jsonStr("\x01\u2028"))
	uassert.Equal(t, `"ünï 🌟"`, jsonStr("ünï 🌟"))
}

func TestStatusString(t *testing.T) {
	uassert.Equal(t, "open", StatusOpen.String())
	uassert.Equal(t, "in_review", StatusInReview.String())
	uassert.Equal(t, "refunded", StatusRefunded.String())
	uassert.Equal(t, "unknown", Status(42).String())
}

// ---- v1: gated tasks, direct offers, combined record ----

// postWith posts a task with a gate and an invite. The test must act as poster.
func postWith(t *testing.T, rlm realm, minDone int, invite string) int64 {
	t.Helper()
	testing.SetOriginSend(chain.Coins{{Denom, reward}})
	id := Post(cross(rlm), "Review the realm", "", "", "code", time.Now().Add(48*time.Hour).Unix(), minDone, invite)
	testing.SetOriginSend(chain.Coins{})
	return id
}

func TestGatedTaskNeedsRecord(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := postWith(t, cur, 2, "")

	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNeedRecord, func() { Take(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(poster))
	{
		fid := post(t, cur, 48)
		testing.SetRealm(testing.NewUserRealm(doer))
		Take(cross(cur), fid)
		Submit(cross(cur), fid, "https://x.dev/w")
		testing.SetRealm(testing.NewUserRealm(poster))
		Approve(cross(cur), fid)
	}
	testing.SetRealm(testing.NewUserRealm(doer))
	uassert.AbortsWithMessage(t, cur, ErrNeedRecord, func() { Take(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(poster))
	{
		fid := post(t, cur, 48)
		testing.SetRealm(testing.NewUserRealm(doer))
		Take(cross(cur), fid)
		Submit(cross(cur), fid, "https://x.dev/w")
		testing.SetRealm(testing.NewUserRealm(poster))
		Approve(cross(cur), fid)
	}
	uassert.Equal(t, 2, Completed(doer))
	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)
	uassert.Equal(t, `"taken"`, field(TaskJSON(id), "status"))
	uassert.Equal(t, "2", field(TaskJSON(id), "minDone"))
}

func TestDirectOfferOnlyForInvitee(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	id := postWith(t, cur, 0, doer.String())
	uassert.Equal(t, `"`+doer.String()+`"`, field(TaskJSON(id), "invite"))
	uassert.Equal(t, 1, strings.Count(InvitesJSON(doer, 0, 10), `"id":`))
	uassert.Equal(t, 0, strings.Count(InvitesJSON(other, 0, 10), `"id":`))

	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrInviteOnly, func() { Take(cross(cur), id) })

	testing.SetRealm(testing.NewUserRealm(doer))
	Take(cross(cur), id)
	Release(cross(cur), id)
	// Released offers stay with the same person.
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, ErrInviteOnly, func() { Take(cross(cur), id) })
	uassert.True(t, strings.Contains(Render("task/1"), "Offered to"), Render("task/1"))
}

func TestPostRejectsBadGateOrInvite(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	dl := time.Now().Add(48 * time.Hour).Unix()
	cases := []struct {
		min int
		inv string
		err string
	}{
		{-1, "", ErrMinDone},
		{MaxMinDone + 1, "", ErrMinDone},
		{0, "g1notanaddress", ErrInvite},
		{0, poster.String(), ErrInviteSelf},
	}
	for _, c := range cases {
		testing.SetOriginSend(chain.Coins{{Denom, reward}})
		uassert.AbortsWithMessage(t, cur, c.err, func() {
			Post(cross(cur), "Valid title", "", "", "docs", dl, c.min, c.inv)
		})
	}
	testing.SetOriginSend(chain.Coins{{Denom, reward}})
	id := Post(cross(cur), "Valid title", "", "", "docs", dl, MaxMinDone, "  "+doer.String()+" ")
	uassert.Equal(t, `"`+doer.String()+`"`, field(TaskJSON(id), "invite"))
}

func TestRecordCountsBothBoards(cur realm, t *testing.T) {
	reset()
	// Nothing was ever done on gild/v0 in this test chain, so v1 alone counts.
	uassert.Equal(t, 0, Completed(doer))
	uassert.True(t, HasCompleted(doer, 0))
	testing.SetRealm(testing.NewUserRealm(poster))
	{
		fid := post(t, cur, 48)
		testing.SetRealm(testing.NewUserRealm(doer))
		Take(cross(cur), fid)
		Submit(cross(cur), fid, "https://x.dev/w")
		testing.SetRealm(testing.NewUserRealm(poster))
		Approve(cross(cur), fid)
	}
	uassert.Equal(t, 1, Completed(doer))
	uassert.Equal(t, reward, Earned(doer))
	uassert.True(t, HasCompleted(doer, 1))
	uassert.False(t, HasCompleted(doer, 2))
	uassert.Equal(t, "1", field(ProfileJSON(doer), "completed"))
}

func TestRenderHomeShowsRulesAndGates(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(poster))
	postWith(t, cur, 3, "")
	home := Render("")
	uassert.True(t, strings.Contains(home, "3+ paid tasks"), home)
	uassert.True(t, strings.Contains(home, "HasCompleted"), home)
	uassert.True(t, strings.Contains(home, AppURL), home)
	uassert.True(t, strings.Contains(Render("task/1"), "$help&func=Take"), Render("task/1"))
}

func TestCellKeepsTablesIntact(t *testing.T) {
	uassert.Equal(t, `a \| b c`, cell("a | b\nc"))
}

// field returns the raw JSON value of key in a flat object, e.g. `"open"` or `3`.
func field(js, key string) string {
	i := strings.Index(js, `"`+key+`":`)
	if i < 0 {
		return ""
	}
	rest := js[i+len(key)+3:]
	if strings.HasPrefix(rest, `"`) {
		end := strings.Index(rest[1:], `"`)
		return rest[:end+2]
	}
	end := strings.IndexAny(rest, ",}")
	return rest[:end]
}
