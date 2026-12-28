package server

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/fstest"

	"github.com/onatakduman/rustdesk-api-lite/internal/store"
)

// Adding a provider checks that its address answers and never replaces one that is there.
func TestAddProvider(t *testing.T) {
	h := newHarness(t)
	h.user("root", true)
	root := h.consoleLogin("root")
	idp := fakeProvider(t, nil)
	put := func(name string, body map[string]any) (int, map[string]any) {
		body["client_id"], body["client_secret"] = "id", "secret"
		code, raw, _ := h.admin(root, "PUT", "/console/api/oidc/"+name, body)
		out := map[string]any{}
		_ = json.Unmarshal([]byte(raw), &out)
		return code, out
	}
	if code, out := put("corp", map[string]any{"issuer": idp.URL + "/nothing-here", "create": true}); code != 400 || out["unreachable"] != true {
		t.Fatalf("an address without a sign-in service: %d %v", code, out)
	}
	if code, out := put("corp%20name", map[string]any{"issuer": idp.URL, "create": true}); code != 400 {
		t.Fatalf("a name the app cannot use: %d %v", code, out)
	}
	if code, out := put("corp", map[string]any{"issuer": idp.URL, "create": true}); code != 200 {
		t.Fatalf("add: %d %v", code, out)
	}
	if code, out := put("corp", map[string]any{"issuer": idp.URL, "create": true}); code != 409 || out["exists"] != true {
		t.Fatalf("add over an existing one: %d %v", code, out)
	}
	// Its other settings can be changed while the provider is down, its address cannot.
	idp.Close()
	if code, out := put("corp", map[string]any{"issuer": idp.URL, "auto_register": true}); code != 200 {
		t.Fatalf("edit while the provider is down: %d %v", code, out)
	}
	if code, out := put("corp", map[string]any{"issuer": idp.URL + "/other"}); code != 400 || out["unreachable"] != true {
		t.Fatalf("a new address that does not answer: %d %v", code, out)
	}
	if p, err := h.st.OIDCProvider("corp"); err != nil || p.Issuer != idp.URL || !p.AutoRegister {
		t.Fatalf("stored: %+v %v", p, err)
	}
}

// Of two people who add a provider under one name at once, one is told that it is taken.
func TestAddProviderAtOnce(t *testing.T) {
	h := newHarness(t)
	h.user("root", true)
	root := h.consoleLogin("root")
	idp := fakeProvider(t, nil)
	var added, taken atomic.Int32
	var wg sync.WaitGroup
	for i := range 12 {
		wg.Go(func() {
			code, raw, _ := h.admin(root, "PUT", "/console/api/oidc/corp", map[string]any{"issuer": idp.URL, "client_id": fmt.Sprint("client", i), "client_secret": "s", "create": true})
			switch code {
			case 200:
				added.Add(1)
			case 409:
				taken.Add(1)
			default:
				t.Errorf("%d %s", code, raw)
			}
		})
	}
	wg.Wait()
	if added.Load() != 1 || taken.Load() != 11 {
		t.Fatalf("%d added, %d refused", added.Load(), taken.Load())
	}
}

// A sign-in that asked the old address while it was being changed must not bring the old endpoints back.
func TestEndpointsBelongToTheAddress(t *testing.T) {
	before, after := fakeProvider(t, nil), fakeProvider(t, nil)
	c := newOIDCCache()
	if _, err := c.discover(&store.OIDCProvider{Name: "corp", Issuer: before.URL}); err != nil {
		t.Fatal(err)
	}
	m, err := c.discover(&store.OIDCProvider{Name: "corp", Issuer: after.URL})
	if err != nil || !strings.HasPrefix(m.TokenEndpoint, after.URL) {
		t.Fatalf("endpoints of the old address: %+v %v", m, err)
	}
}

// The app gets a logo for the providers it has none for.
func TestProviderIcons(t *testing.T) {
	h := newHarness(t)
	for _, kind := range []string{"google", "keycloak"} {
		h.app.cfg.Web.(fstest.MapFS)["logos/"+kind+".svg"] = &fstest.MapFile{Data: []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"/>\n")}
	}
	for _, name := range []string{"google", "google-2", "keycloak", "corp"} {
		if err := h.st.SaveOIDCProvider(&store.OIDCProvider{Name: name, Issuer: "https://id.example.com", ClientID: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	_, raw, _ := h.call("GET", "/api/login-options", "", nil)
	var opts []string
	if err := json.Unmarshal([]byte(raw), &opts); err != nil || len(opts) != 5 {
		t.Fatalf("login options: %v %s", err, raw)
	}
	var list []struct{ Name, Icon string }
	if err := json.Unmarshal([]byte(strings.TrimPrefix(opts[0], "common-oidc/")), &list); err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, p := range list {
		got[p.Name] = strings.HasPrefix(p.Icon, "<svg ")
		if p.Icon != "" && !got[p.Name] {
			t.Errorf("%s: not an SVG document: %.40s", p.Name, p.Icon)
		}
	}
	if got["google"] || !got["google-2"] || !got["keycloak"] || got["corp"] {
		t.Fatalf("logos: %v", got)
	}
}
