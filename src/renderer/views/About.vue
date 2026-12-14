<template>
    <div class="flex flex-col items-center justify-center h-[calc(100vh-9rem)]">
        <img class="w-48" src="/img/winboat_logo.svg" alt="The WinBoat Logo" />
        <h2 class="mb-0">WinBoat</h2>
        <p class="text-sm text-gray-500">Windows for 🐧 penguins</p>
        <p class="text-gray-400 !mt-4">v{{ appVer }} {{ isDev ? "Dev" : "" }}</p>

        <x-card class="w-[min(32rem,90vw)] my-8 p-4 backdrop-blur-xl bg-neutral-800/30">
            <h3 class="my-0 text-lg font-semibold">Application updates</h3>
            <p class="text-sm text-neutral-400 !mt-2">
                Checks
                <a @click="openAnchorLink" :href="releasesUrl" class="underline cursor-pointer">{{ repositoryLabel }}</a>
                for new releases built from this install's source repository.
            </p>
            <p v-if="updateStatus" class="text-sm !mt-3" :class="updateAvailable ? 'text-indigo-300' : 'text-neutral-400'">
                {{ updateStatus }}
            </p>
            <x-progressbar v-if="installing && downloadProgress < 1" class="my-3"></x-progressbar>
            <div class="flex flex-wrap gap-2 !mt-4">
                <x-button :disabled="checking" @click="checkForUpdates">
                    <x-label>{{ checking ? "Checking…" : "Check for updates" }}</x-label>
                </x-button>
                <x-button v-if="updateAvailable && latestRelease" :disabled="installing" toggled @click="installUpdate">
                    <x-label>{{ installButtonLabel }}</x-label>
                </x-button>
                <x-button v-if="latestRelease" @click="openLink(latestRelease.htmlUrl)">
                    <x-label>Release notes</x-label>
                </x-button>
            </div>
            <p v-if="installError" class="text-sm text-red-400 !mt-2">{{ installError }}</p>
        </x-card>

        <p class="text-gray-400 !mt-8">
            WinBoat is
            <a @click="openAnchorLink" :href="repoUrl" class="cursor-pointer">open-source software</a>
        </p>
        <p class="text-gray-400 !mt-0">Copyright (c) 2026 TibixDev · fork maintained by ryokubaka</p>
        <p class="text-sm text-gray-500 text-center !mt-16 w-[40vw]">
            WinBoat is not affiliated with Microsoft Corporation, nor is it endorsed or sponsored by them. "Windows" is
            a registered trademark of Microsoft Corporation, and all associated assets (icons, logos, etc.) are the
            property of Microsoft.
        </p>
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { WinboatConfig } from "../lib/config";
import {
    type AppReleaseInfo,
    checkForAppUpdate,
    releasesPageUrl,
    resolveUpdateRepository,
} from "../lib/releaseFeed";
import { openAnchorLink, openLink } from "../utils/openLink";

const electron: typeof import("electron") = require("electron");
const ipcRenderer = electron.ipcRenderer;

const appVer = import.meta.env.VITE_APP_VERSION;
const isDev = import.meta.env.DEV;
const wbConfig = WinboatConfig.getInstance();

const checking = ref(false);
const installing = ref(false);
const updateAvailable = ref(false);
const updateStatus = ref("");
const latestRelease = ref<AppReleaseInfo | null>(null);
const downloadProgress = ref(0);
const installError = ref("");

const repository = computed(() => resolveUpdateRepository(wbConfig.config));
const releasesUrl = computed(() => releasesPageUrl(repository.value));
const repositoryLabel = computed(() => `${repository.value.owner}/${repository.value.repo}`);
const repoUrl = computed(() => `https://github.com/${repository.value.owner}/${repository.value.repo}`);
const installButtonLabel = computed(() => {
    if (installing.value) return "Installing…";
    if (process.platform === "linux" && latestRelease.value?.debDownloadUrl) return "Download & install .deb";
    return "Open download page";
});

async function checkForUpdates() {
    checking.value = true;
    installError.value = "";
    try {
        const result = await checkForAppUpdate(appVer, wbConfig.config);
        latestRelease.value = result.release;
        updateAvailable.value = result.updateAvailable;
        if (!result.release) {
            updateStatus.value = "Could not reach GitHub or no release is published yet.";
        } else if (result.updateAvailable) {
            updateStatus.value = `Update available: v${result.release.version} (you have v${appVer}).`;
        } else {
            updateStatus.value = `You're on the latest release (v${appVer}).`;
        }
    } finally {
        checking.value = false;
    }
}

async function installUpdate() {
    if (!latestRelease.value) return;
    installError.value = "";
    if (process.platform !== "linux" || !latestRelease.value.debDownloadUrl) {
        openAnchorLink(latestRelease.value.htmlUrl);
        return;
    }
    installing.value = true;
    downloadProgress.value = 0;
    const progressHandler = (
        _event: Electron.IpcRendererEvent,
        payload: { fraction: number; status: string },
    ) => {
        downloadProgress.value = payload.fraction;
        updateStatus.value = payload.status;
    };
    ipcRenderer.on("app-update:progress", progressHandler);
    try {
        const fileName = `winboat-${latestRelease.value.version}-amd64.deb`;
        const debPath = await ipcRenderer.invoke(
            "app-update:download-deb",
            latestRelease.value.debDownloadUrl,
            fileName,
        );
        await ipcRenderer.invoke("app-update:install-deb", debPath);
    } catch (error) {
        installError.value = error instanceof Error ? error.message : String(error);
    } finally {
        ipcRenderer.removeListener("app-update:progress", progressHandler);
        installing.value = false;
        downloadProgress.value = 0;
    }
}

onMounted(() => {
    void checkForUpdates();
});
</script>