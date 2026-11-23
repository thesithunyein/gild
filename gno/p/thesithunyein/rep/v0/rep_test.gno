package rep

import (
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var (
	alice = testutils.TestAddress("alice")
	bob   = testutils.TestAddress("bob")
	carol = testutils.TestAddress("carol")
)

func rec(id string, poster, doer address, amount int64) Record {
	return Record{TaskID: id, Title: "task " + id, Poster: poster, Doer: doer, Amount: amount, Denom: "ugnot", At: time.Now()}
}

func TestAddCountsBothSides(t *testing.T) {
	b := NewBook(5)
	b.Add(rec("1", alice, bob, 100))
	b.Add(rec("2", alice, bob, 50))
	b.Add(rec("3", carol, alice, 30))

	bp := b.Profile(bob)
	uassert.Equal(t, 2, bp.Completed)
	uassert.Equal(t, int64(150), bp.Earned)
	uassert.Equal(t, 0, bp.Posted)

	ap := b.Profile(alice)
	uassert.Equal(t, 1, ap.Completed)
	uassert.Equal(t, int64(30), ap.Earned)
	uassert.Equal(t, 2, ap.Posted)
	uassert.Equal(t, int64(150), ap.Spent)

	uassert.Equal(t, 3, b.Total())
	uassert.Equal(t, int64(180), b.Volume())
	uassert.Equal(t, 3, b.Size())
	uassert.True(t, b.HasCompleted(bob, 2))
	uassert.False(t, b.HasCompleted(bob, 3))
}

func TestUnknownAddressIsEmpty(t *testing.T) {
	b := NewBook(5)
	p := b.Profile(carol)
	uassert.Equal(t, 0, p.Completed)
	uassert.Equal(t, int64(0), p.Earned)
	uassert.Equal(t, 0, len(p.Recent()))
	uassert.Equal(t, 0, b.Size())
}

func TestRecentIsNewestFirstAndCapped(t *testing.T) {
	b := NewBook(2)
	b.Add(rec("1", alice, bob, 1))
	b.Add(rec("2", alice, bob, 1))
	b.Add(rec("3", alice, bob, 1))
	r := b.Profile(bob).Recent()
	uassert.Equal(t, 2, len(r))
	uassert.Equal(t, "3", r[0].TaskID)
	uassert.Equal(t, "2", r[1].TaskID)
}

func TestRecentIsACopy(t *testing.T) {
	b := NewBook(5)
	b.Add(rec("1", alice, bob, 1))
	r := b.Profile(bob).Recent()
	r[0].TaskID = "changed"
	uassert.Equal(t, "1", b.Profile(bob).Recent()[0].TaskID)
}

func TestDefaultRecent(t *testing.T) {
	b := NewBook(0)
	for i := 0; i < DefaultRecent+5; i++ {
		b.Add(rec("x", alice, bob, 1))
	}
	uassert.Equal(t, DefaultRecent, len(b.Profile(bob).Recent()))
	uassert.Equal(t, DefaultRecent+5, b.Completed(bob))
}

func TestAddRejectsBadRecords(cur realm, t *testing.T) {
	b := NewBook(5)
	cases := []struct {
		name string
		r    Record
		msg  string
	}{
		{"same person", rec("1", alice, alice, 1), "rep: doer and poster must differ"},
		{"zero amount", rec("1", alice, bob, 0), "rep: amount must be positive"},
		{"negative amount", rec("1", alice, bob, -5), "rep: amount must be positive"},
		{"no task id", rec("", alice, bob, 1), "rep: task id is required"},
		{"bad doer", rec("1", alice, address("nope"), 1), "rep: invalid doer address"},
		{"bad poster", rec("1", address(""), bob, 1), "rep: invalid poster address"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			uassert.PanicsWithMessage(t, cur, c.msg, func() { b.Add(c.r) })
		})
	}
	uassert.Equal(t, 0, b.Total())
}

func TestEarnedOverflowIsRejected(cur realm, t *testing.T) {
	b := NewBook(5)
	b.Add(rec("1", alice, bob, maxInt64))
	uassert.PanicsWithMessage(t, cur, "rep: earned overflow", func() { b.Add(rec("2", carol, bob, 1)) })
}
