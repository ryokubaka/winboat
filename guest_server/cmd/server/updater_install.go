//go:build windows

package main

import (
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

const updaterServiceName = "WinBoatGuestServerUpdater"

// ensureUpdaterInstalled registers the guest updater service when a deployment
// was created before that service existed. The updater exe ships inside the
// server tree (bootstrap\) so a guest-server update can install it. The guest
// server runs as SYSTEM, which can create the service. Failures are logged
// and do not stop the API.
func ensureUpdaterInstalled() {
	exe, err := os.Executable()
	if err != nil {
		log.Printf("updater install: executable path: %v", err)
		return
	}
	serverDir := filepath.Dir(exe)
	root := filepath.Dir(serverDir)
	bootstrap := filepath.Join(serverDir, "bootstrap", "winboat_guest_server_updater.exe")
	if _, err := os.Stat(bootstrap); err != nil {
		log.Printf("updater install: bootstrap missing at %s", bootstrap)
		return
	}

	destDir := filepath.Join(root, "updater")
	dest := filepath.Join(destDir, "winboat_guest_server_updater.exe")
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		log.Printf("updater install: %v", err)
		return
	}

	if err := stopUpdaterService(); err != nil {
		log.Printf("updater install: stop: %v", err)
	}
	if err := copyFile(bootstrap, dest); err != nil {
		log.Printf("updater install: copy: %v", err)
		return
	}

	nssm := filepath.Join(root, "nssm.exe")
	if _, err := os.Stat(nssm); err != nil {
		log.Printf("updater install: nssm.exe missing at %s", nssm)
		return
	}

	if !updaterServiceExists() {
		if err := run(nssm, "install", updaterServiceName, dest); err != nil {
			log.Printf("updater install: nssm install: %v", err)
			return
		}
		_ = run(nssm, "set", updaterServiceName, "Start", "SERVICE_AUTO_START")
		_ = run(nssm, "set", updaterServiceName, "AppDirectory", destDir)
		_ = run(nssm, "set", updaterServiceName, "Description", "WinBoat Guest Server Updater on port 7150")
		_ = run(nssm, "set", updaterServiceName, "ObjectName", `NT AUTHORITY\SYSTEM`)
		_ = exec.Command("netsh", "advfirewall", "firewall", "add", "rule",
			"name=Allow WinBoat Updater 7150", "dir=in", "action=allow", "protocol=TCP", "localport=7150").Run()
		log.Printf("updater install: registered %s", updaterServiceName)
	}

	if err := run(nssm, "start", updaterServiceName); err != nil {
		log.Printf("updater install: start: %v", err)
		return
	}
	log.Printf("updater install: %s is started", updaterServiceName)
}

func updaterServiceExists() bool {
	m, err := mgr.Connect()
	if err != nil {
		return false
	}
	defer m.Disconnect()
	s, err := m.OpenService(updaterServiceName)
	if err != nil {
		return false
	}
	s.Close()
	return true
}

func stopUpdaterService() error {
	m, err := mgr.Connect()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	s, err := m.OpenService(updaterServiceName)
	if err != nil {
		return nil
	}
	defer s.Close()
	status, err := s.Query()
	if err != nil {
		return err
	}
	if status.State == svc.Stopped {
		return nil
	}
	if _, err := s.Control(svc.Stop); err != nil {
		return err
	}
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		status, err = s.Query()
		if err != nil {
			return err
		}
		if status.State == svc.Stopped {
			return nil
		}
		time.Sleep(300 * time.Millisecond)
	}
	return fmt.Errorf("%s did not stop", updaterServiceName)
}

func copyFile(src, dest string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dest, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, in)
	return err
}

func run(name string, args ...string) error {
	cmd := exec.Command(name, args...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%w: %s", err, out)
	}
	return nil
}
