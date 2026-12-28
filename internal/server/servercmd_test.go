package server

import (
	"net"
	"strings"
	"testing"
)

// hbbsLike answers like hbbs does: one command per connection, and nothing for one it does not know.
func hbbsLike(t *testing.T) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			buf := make([]byte, 1024)
			n, _ := conn.Read(buf)
			switch string(buf[:n]) {
			case "h":
				conn.Write([]byte("relay-servers(rs) <separated by ,>\nreload-geo(rg)\n"))
			case "rs":
				conn.Write([]byte("relay.example.com\n"))
			}
			conn.Close()
		}
	}()
	return ln.Addr().String()
}

func TestServerCommands(t *testing.T) {
	h := newHarness(t)
	h.user("root", true)
	h.user("eve", false)
	root, path := h.consoleLogin("root"), "/console/api/server-cmd"
	if err := h.st.SetSetting(keyHbbsCmd, hbbsLike(t)); err != nil {
		t.Fatal(err)
	}
	if err := h.st.SetSetting(keyHbbrCmd, "127.0.0.1:1"); err != nil {
		t.Fatal(err)
	}
	for cmd, want := range map[string]string{"h": "reload-geo(rg)", " rs ": "relay.example.com", "nope": ""} {
		code, raw, m := h.admin(root, "POST", path, map[string]string{"target": "hbbs", "cmd": cmd})
		if out, _ := m["output"].(string); code != 200 || !strings.Contains(out, want) || (want == "" && out != "") {
			t.Errorf("%q: %d %s", cmd, code, raw)
		}
	}
	for _, in := range []map[string]string{{"target": "sh", "cmd": "h"}, {"target": "hbbs", "cmd": " "}, {"target": "hbbs", "cmd": "h\nrs"}, {"target": "hbbs", "cmd": strings.Repeat("x", 1001)}} {
		if code, raw, _ := h.admin(root, "POST", path, in); code != 400 {
			t.Errorf("%v: %d %s", in, code, raw)
		}
	}
	if code, raw, _ := h.admin(root, "POST", path, map[string]string{"target": "hbbr", "cmd": "h"}); code != 502 || !strings.Contains(raw, "could not reach hbbr") {
		t.Errorf("hbbr is not there: %d %s", code, raw)
	}
	if code, raw, _ := h.admin(h.consoleLogin("eve"), "POST", path, map[string]string{"target": "hbbs", "cmd": "h"}); code != 403 {
		t.Errorf("only administrators run commands: %d %s", code, raw)
	}
	// The terminal asks for the list of commands by itself; only what somebody typed is a change.
	_, _, m := h.admin(root, "GET", "/console/api/logs/changes?limit=50", nil)
	ran := 0
	for _, x := range m["rows"].([]any) {
		if x := x.(map[string]any); x["action"] == "server.command" {
			ran++
			if x["detail"] == "h" {
				t.Errorf("the list of commands is in the log: %v", x)
			}
		}
	}
	if ran != 2 {
		t.Errorf("%d commands in the log, want 2", ran)
	}
}
