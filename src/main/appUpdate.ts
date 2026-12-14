import { app, dialog, ipcMain, net } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function sendProgress(webContents: Electron.WebContents, fraction: number, status: string) {
    webContents.send("app-update:progress", { fraction, status });
}

async function downloadFile(
    url: string,
    destination: string,
    webContents: Electron.WebContents,
): Promise<void> {
    await fs.promises.mkdir(path.dirname(destination), { recursive: true });
    await new Promise<void>((resolve, reject) => {
        const request = net.request(url);
        request.on("response", response => {
            if (response.statusCode && response.statusCode >= 400) {
                reject(new Error(`Download failed: HTTP ${response.statusCode}`));
                return;
            }
            const total = Number(response.headers["content-length"] ?? 0);
            let received = 0;
            const file = fs.createWriteStream(destination);
            response.on("data", (chunk: Buffer) => {
                received += chunk.length;
                file.write(chunk);
                if (total > 0) {
                    sendProgress(webContents, received / total, "Downloading update…");
                }
            });
            response.on("end", () => {
                file.end();
                resolve();
            });
            response.on("error", reject);
        });
        request.on("error", reject);
        request.end();
    });
}

function installDeb(debPath: string): Promise<number> {
    return new Promise(resolve => {
        const installer = spawn("pkexec", ["dpkg", "-i", debPath], {
            stdio: "inherit",
        });
        installer.on("error", () => resolve(127));
        installer.on("close", code => resolve(code ?? 1));
    });
}

export function registerAppUpdateHandlers(): void {
    ipcMain.handle("app-update:download-deb", async (event, downloadUrl: string, fileName: string) => {
        if (!downloadUrl || !fileName.endsWith(".deb")) {
            throw new Error("Invalid update download request");
        }
        const safeName = path.basename(fileName);
        const destination = path.join(app.getPath("temp"), safeName);
        sendProgress(event.sender, 0, "Starting download…");
        await downloadFile(downloadUrl, destination, event.sender);
        sendProgress(event.sender, 1, "Download complete");
        return destination;
    });

    ipcMain.handle("app-update:install-deb", async (_event, debPath: string) => {
        if (!debPath.endsWith(".deb") || !fs.existsSync(debPath)) {
            throw new Error("Update package not found");
        }
        const confirm = await dialog.showMessageBox({
            type: "question",
            buttons: ["Install and restart", "Cancel"],
            defaultId: 0,
            cancelId: 1,
            title: "Install WinBoat update",
            message: "WinBoat will quit and install the downloaded package.",
            detail: "You may be prompted for your administrator password. WinBoat will restart after installation.",
        });
        if (confirm.response !== 0) return { installed: false };

        const exitCode = await installDeb(debPath);
        if (exitCode !== 0) {
            throw new Error(`Package install failed (exit ${exitCode}). Try installing the .deb manually.`);
        }
        app.relaunch();
        app.exit(0);
        return { installed: true };
    });
}