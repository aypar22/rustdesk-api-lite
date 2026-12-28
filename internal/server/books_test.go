package server

import (
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/onatakduman/rustdesk-api-lite/internal/store"
)

// peers returns the entries of a book by their id.
func (h *harness) peers(cookie, guid string) map[string]map[string]any {
	h.t.Helper()
	code, raw, m := h.admin(cookie, "GET", "/console/api/address-books/"+guid, nil)
	if code != 200 {
		h.t.Fatalf("read the book: %d %s", code, raw)
	}
	out := map[string]map[string]any{}
	for _, p := range m["peers"].([]any) {
		p := p.(map[string]any)
		out[p["id"].(string)] = p
	}
	return out
}

func list(v any) []string {
	out := []string{}
	for _, x := range v.([]any) {
		out = append(out, x.(string))
	}
	return out
}

// Adding from the console never overwrites what a book already holds.
func TestAddPeersKeepsWhatIsThere(t *testing.T) {
	h := newHarness(t)
	bob := h.user("bob", false)
	h.user("cy", false)
	book, _ := h.st.PersonalAB(bob.ID)
	if err := h.st.PutPeer(book, store.Peer{"id": "111", "alias": "mine", "hash": "secret"}); err != nil {
		t.Fatal(err)
	}
	cookie, path := h.consoleLogin("bob"), "/console/api/address-books/"+book+"/peers/add"
	code, raw, m := h.admin(cookie, "POST", path, map[string]any{"peers": []map[string]any{{"id": "111", "alias": "other"}, {"id": "222", "alias": "new"}}})
	if code != 200 || m["added"] != float64(1) || !slices.Equal(list(m["skipped"]), []string{"111"}) {
		t.Fatalf("add: %d %s", code, raw)
	}
	got := h.peers(cookie, book)
	if got["111"]["alias"] != "mine" || got["111"]["hash"] != "secret" || got["222"]["alias"] != "new" {
		t.Fatalf("after adding: %v", got)
	}
	if code, raw, _ := h.admin(h.consoleLogin("cy"), "POST", path, map[string]any{"peers": []map[string]any{{"id": "333"}}}); code != 404 {
		t.Fatalf("a stranger must not even learn that the book exists: %d %s", code, raw)
	}
}

func TestTransferPeers(t *testing.T) {
	h := newHarness(t)
	bob, cy := h.user("bob", false), h.user("cy", false)
	personal, _ := h.st.PersonalAB(bob.ID)
	cyBook, _ := h.st.PersonalAB(cy.ID)
	field, err := h.st.CreateAB(bob.ID, "Field", "")
	if err != nil {
		t.Fatal(err)
	}
	depot, err := h.st.CreateAB(bob.ID, "Depot", "")
	if err != nil {
		t.Fatal(err)
	}
	put := func(guid string, p store.Peer) {
		t.Helper()
		if err := h.st.PutPeer(guid, p); err != nil {
			t.Fatal(err)
		}
	}
	put(personal, store.Peer{"id": "111", "alias": "one", "hash": "h1", "tags": []string{"vip"}})
	put(personal, store.Peer{"id": "222", "alias": "two", "hash": "h2"})
	put(field, store.Peer{"id": "222", "alias": "already here"})
	put(field, store.Peer{"id": "333", "alias": "three", "password": "p3"})
	if err := h.st.SetShares(field, []store.Share{{UserID: cy.ID, Rule: store.RuleRead}}); err != nil {
		t.Fatal(err)
	}
	cookie := h.consoleLogin("bob")
	move := func(cookie, from string, body map[string]any) (int, string, map[string]any) {
		t.Helper()
		return h.admin(cookie, "POST", "/console/api/address-books/"+from+"/peers/transfer", body)
	}

	// A copy leaves the source alone, skips what is there and never carries a password.
	code, raw, m := move(cookie, personal, map[string]any{"ids": []string{"111", "222"}, "to": field})
	if code != 200 || m["done"] != float64(1) || !slices.Equal(list(m["skipped"]), []string{"222"}) {
		t.Fatalf("copy: %d %s", code, raw)
	}
	got := h.peers(cookie, field)
	if got["222"]["alias"] != "already here" || got["111"]["alias"] != "one" {
		t.Fatalf("after the copy: %v", got)
	}
	if hash, _ := got["111"]["hash"].(string); hash != "" {
		t.Fatalf("a copy must not carry the saved password: %v", got["111"])
	}
	if tags, _ := got["111"]["tags"].([]any); len(tags) != 0 {
		t.Fatalf("a tag the other book does not have must not travel: %v", got["111"])
	}
	if len(h.peers(cookie, personal)) != 2 {
		t.Fatal("a copy must not take anything out of the source")
	}

	// A move between two books of one owner and one kind keeps the password; what is skipped stays behind.
	code, raw, m = move(cookie, field, map[string]any{"ids": []string{"333"}, "to": depot, "move": true})
	if code != 200 || m["done"] != float64(1) {
		t.Fatalf("move: %d %s", code, raw)
	}
	if got := h.peers(cookie, depot); got["333"]["password"] != "p3" {
		t.Fatalf("after the move: %v", got)
	}
	if _, still := h.peers(cookie, field)["333"]; still {
		t.Fatal("a moved entry must leave the source")
	}
	// From a personal to a shared book the password would become readable for others.
	if code, raw, _ = move(cookie, personal, map[string]any{"ids": []string{"222"}, "to": depot, "move": true}); code != 200 {
		t.Fatalf("move to a shared book: %d %s", code, raw)
	}
	if hash, _ := h.peers(cookie, depot)["222"]["hash"].(string); hash != "" {
		t.Fatal("a password must not move from a personal to a shared book")
	}

	// Who may only read can copy out, but neither move out nor put in.
	reader := h.consoleLogin("cy")
	if code, raw, _ = move(reader, field, map[string]any{"ids": []string{"111"}, "to": cyBook}); code != 200 {
		t.Fatalf("a reader copies: %d %s", code, raw)
	}
	if code, _, _ = move(reader, field, map[string]any{"ids": []string{"111"}, "to": cyBook, "move": true}); code != 403 {
		t.Fatalf("a reader must not move: %d", code)
	}
	if code, _, _ = move(reader, cyBook, map[string]any{"ids": []string{"111"}, "to": field}); code != 403 {
		t.Fatalf("a reader must not put in: %d", code)
	}
	if code, _, _ = move(reader, cyBook, map[string]any{"ids": []string{"111"}, "to": depot}); code != 404 {
		t.Fatalf("a book that is not shared must look like it does not exist: %d", code)
	}
	if code, _, _ = move(cookie, field, map[string]any{"ids": []string{"111"}, "to": field}); code != 400 {
		t.Fatalf("a book onto itself: %d", code)
	}
}

// The search in the logs takes ids the way the console shows them, and wildcards as plain text.
func TestLogSearch(t *testing.T) {
	h := newHarness(t)
	h.user("ada", true)
	h.user("percent%user", false)
	cookie := h.consoleLogin("ada")
	h.login("percent%user")
	total := func(q string) float64 {
		t.Helper()
		code, raw, m := h.admin(cookie, "GET", "/console/api/logs/logins?q="+q, nil)
		if code != 200 {
			t.Fatalf("logs: %d %s", code, raw)
		}
		return m["total"].(float64)
	}
	for q, want := range map[string]float64{"": 2, "ada": 1, "100200300": 1, "100+200+300": 1, "%25": 1, "nobody": 0} {
		if got := total(q); got != want {
			t.Errorf("search %q: %v rows, want %v", q, got, want)
		}
	}
}

// The console marks the session it runs in, so that nobody signs themselves out by mistake.
func TestSessionsNameTheOwnOne(t *testing.T) {
	h := newHarness(t)
	h.user("ada", true)
	h.consoleLogin("ada")
	cookie := h.consoleLogin("ada")
	_, raw, m := h.admin(cookie, "GET", "/console/api/sessions", nil)
	current, _ := m["current"].(string)
	if n := len(m["sessions"].([]any)); n != 2 || current == "" || !strings.Contains(raw, `"id":"`+current+`"`) {
		t.Fatalf("sessions: %s", raw)
	}
	if code, _, _ := h.admin(cookie, "DELETE", "/console/api/sessions/"+current, nil); code != 200 {
		t.Fatalf("end the own session: %d", code)
	}
	if code, _, _ := h.admin(cookie, "GET", "/console/api/sessions", nil); code != 401 {
		t.Fatalf("the named session must be the caller's: %d", code)
	}
}

func TestWebClientAddress(t *testing.T) {
	h := newHarness(t)
	h.user("ada", true)
	h.user("bob", false)
	cookie := h.consoleLogin("ada")
	for v, want := range map[string]int{
		"https://web.example.com/#/{id}@{server}?key={key}": 200, "http://localhost:8080/{id}": 200, "": 200,
		"javascript:alert('{id}')": 400, "http://web.example.com/{id}": 400, "https://web.example.com/": 400, "//web.example.com/{id}": 400,
	} {
		if code, raw, _ := h.admin(cookie, "PUT", "/console/api/settings", map[string]any{"web_client": v}); code != want {
			t.Errorf("web client %q: %d %s, want %d", v, code, raw, want)
		}
	}
	h.admin(cookie, "PUT", "/console/api/settings", map[string]any{"web_client": "https://web.example.com/{id}"})
	if _, raw, m := h.admin(h.consoleLogin("bob"), "GET", "/console/api/overview", nil); m["web_client"] != "https://web.example.com/{id}" {
		t.Fatalf("every user needs the address for the menu: %s", raw)
	}
}

// The app and the console change fields of one entry at the same time: every change stays.
func TestPatchesOfOneEntryDoNotGetLost(t *testing.T) {
	h := newHarness(t)
	u := h.user("ada", false)
	guid, err := h.st.PersonalAB(u.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := h.st.PutPeer(guid, store.Peer{"id": "111", "alias": "pc"}); err != nil {
		t.Fatal(err)
	}
	const n = 40
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() {
			if err := h.st.PatchPeer(guid, store.Peer{"id": "111", fmt.Sprint("field", i): i}); err != nil {
				t.Errorf("patch %d: %v", i, err)
			}
		})
	}
	wg.Wait()
	peers, _, err := h.st.Peers(guid, 0, 0)
	if err != nil || len(peers) != 1 || len(peers[0]) != n+2 {
		t.Fatalf("%d fields left of %d: %v", len(peers[0]), n+2, err)
	}
}
