# WinBoat 0.9.3-ryokubaka

Fork release succeeding **0.9.0-smartcard.2** (ryokubaka/winboat). Replaces the `0.9.0-smartcard.N` pre-release line with a single fork version id.

**0.9.4-ryokubaka** adds in-app updates (About → Check for updates) against the GitHub repository baked in at build time (`package.json` `repository`), with an optional Settings override under Advanced.

## Install / upgrade

Build artifacts follow `package.json` version (`.deb` may show `0.9.3-ryokubaka`).

```bash
cd ~/Documents/github/winboat
git checkout cursor/fix-pin-zorder-f4a6   # until merged to main
bun run build:linux-gs
sudo dpkg -i dist/winboat-0.9.3-ryokubaka-amd64.deb
```

After install, open WinBoat from the menu (`/opt/WinBoat/winboat`). Guest server updates automatically when the app version differs from the running guest API (requires updater healthy on port 7150).

## Changes since 0.9.0-smartcard.2

### CAC / smartcard passthrough

- `/smartcard` on every RemoteApp launch when Smartcard Passthrough is enabled (not only full desktop).
- Flatpak FreeRDP: `--socket=pcsc` so the host reader stays with pcscd.
- CCID readers are not double-claimed via QEMU USB when passthrough is on.
- Built-in **Windows App** entry (Army 365 AVD client).

### CAC PIN helper (guest + host)

- **Enter CAC PIN** WinForms helper (`enter-pin.ps1`) — types into the cloaked Windows Security credential dialog; never auto-submits.
- Guest: `HWND_TOPMOST`, demote **Windows App** / fullscreen **Windows Security**, primary-screen placement, 250ms focus timer.
- Host: **`startPinRailWatch`** while smartcard sessions run — `windowmap` / center / raise **Enter CAC PIN** when RAIL leaves it unmapped or off-screen; unmap huge blank **Windows Security** overlays.

### Windows App / AVD

- Host window watch hides blank RemoteApp shell frames so the AVD desktop can receive input after login.
- Explorer / Windows App launch argument fixes.

### Other

- Guest server updater wires PIN helper before binary swap.
- `usb.ids` download failure no longer aborts release builds.

## Verification checklist (Zorin)

1. `winboat --version` or installed package reports **0.9.3-ryokubaka**.
2. Bundled app includes `startPinRailWatch` (renderer `winboat` bundle).
3. Guest API `/version` matches **0.9.3-ryokubaka** after guest update.
4. Launch **Windows App** → open **Army Desktop** → **Enter CAC PIN** is fully visible and typeable without manual `xdotool`.