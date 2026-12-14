import { createLogger } from "../utils/log";
import { WINBOAT_DIR } from "./constants";
import { isVersionNewer } from "./versionCompare";

// Static ESM import of node-fetch gets bundled with a broken `stream` alias and
// crashes the renderer before Vue mounts (blank window). Match the rest of the app.
const nodeFetch: typeof import("node-fetch").default = require("node-fetch");
const path: typeof import("path") = require("node:path");
const logger = createLogger(path.join(WINBOAT_DIR, "winboat.log"));

export type GitHubReleaseAsset = {
    name: string;
    browser_download_url: string;
};

export type AppReleaseInfo = {
    version: string;
    tag: string;
    htmlUrl: string;
    publishedAt: string;
    debDownloadUrl: string | null;
    appImageDownloadUrl: string | null;
    guestServerZipUrl: string | null;
};

export type UpdateRepository = {
    owner: string;
    repo: string;
};

function stripGitSuffix(name: string): string {
    return name.replace(/\.git$/i, "");
}

export type UpdateRepositoryOverride = {
    updateRepoOwner?: string;
    updateRepoName?: string;
};

/** Repository baked in at build time from package.json, optional config override. */
export function resolveUpdateRepository(
    config?: UpdateRepositoryOverride | null,
    override?: UpdateRepository | null,
): UpdateRepository {
    if (override?.owner && override.repo) {
        return { owner: override.owner, repo: stripGitSuffix(override.repo) };
    }
    const owner = config?.updateRepoOwner?.trim();
    const name = config?.updateRepoName?.trim();
    if (owner && name) {
        return { owner, repo: stripGitSuffix(name) };
    }
    const envOwner = import.meta.env.VITE_UPDATE_REPO_OWNER as string | undefined;
    const envRepo = import.meta.env.VITE_UPDATE_REPO_NAME as string | undefined;
    if (envOwner && envRepo) {
        return { owner: envOwner, repo: stripGitSuffix(envRepo) };
    }
    return { owner: "ryokubaka", repo: "winboat" };
}

export function releasesPageUrl(repository: UpdateRepository): string {
    return `https://github.com/${repository.owner}/${repository.repo}/releases`;
}

function tagToVersion(tag: string): string {
    return tag.trim().replace(/^v/i, "");
}

function pickAsset(assets: GitHubReleaseAsset[], pattern: RegExp): string | null {
    const match = assets.find(asset => pattern.test(asset.name));
    return match?.browser_download_url ?? null;
}

function releaseFromGithubJson(body: {
    tag_name: string;
    html_url: string;
    published_at: string;
    assets: GitHubReleaseAsset[];
}): AppReleaseInfo {
    const assets = body.assets ?? [];
    return {
        version: tagToVersion(body.tag_name),
        tag: body.tag_name,
        htmlUrl: body.html_url,
        publishedAt: body.published_at,
        debDownloadUrl: pickLinuxDeb(assets),
        appImageDownloadUrl: pickAsset(assets, /winboat-.*\.AppImage$/i),
        guestServerZipUrl: pickAsset(assets, /winboat_guest_server\.zip$/i),
    };
}

async function fetchReleaseJson(url: string): Promise<AppReleaseInfo | null> {
    try {
        const res = await nodeFetch(url, {
            headers: { Accept: "application/vnd.github+json", "User-Agent": "WinBoat" },
        });
        if (res.status === 404) return null;
        if (!res.ok) {
            logger.warn(`Release fetch failed: HTTP ${res.status} for ${url}`);
            return null;
        }
        const body = (await res.json()) as {
            tag_name: string;
            html_url: string;
            published_at: string;
            assets: GitHubReleaseAsset[];
        };
        return releaseFromGithubJson(body);
    } catch (error) {
        logger.warn(`Release fetch error: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}

export async function fetchAppReleaseForVersion(
    version: string,
    config?: UpdateRepositoryOverride | null,
): Promise<AppReleaseInfo | null> {
    const repository = resolveUpdateRepository(config);
    const tag = version.trim().startsWith("v") ? version.trim() : `v${version.trim()}`;
    const byTag = `https://api.github.com/repos/${repository.owner}/${repository.repo}/releases/tags/${encodeURIComponent(tag)}`;
    const tagged = await fetchReleaseJson(byTag);
    if (tagged) return tagged;
    return fetchLatestAppRelease(repository);
}

function pickLinuxDeb(assets: GitHubReleaseAsset[]): string | null {
    const arch =
        process.arch === "arm64" ? "arm64" : process.arch === "ia32" ? "i386" : "amd64";
    const archPattern = new RegExp(`winboat-.*-${arch}\\.deb$`, "i");
    return pickAsset(assets, archPattern) ?? pickAsset(assets, /winboat-.*-amd64\.deb$/i);
}

export async function fetchLatestAppRelease(
    repository: UpdateRepository,
): Promise<AppReleaseInfo | null> {
    const url = `https://api.github.com/repos/${repository.owner}/${repository.repo}/releases/latest`;
    return fetchReleaseJson(url);
}

export async function checkForAppUpdate(
    currentVersion: string,
    config?: UpdateRepositoryOverride | null,
): Promise<{ updateAvailable: boolean; release: AppReleaseInfo | null; repository: UpdateRepository }> {
    const resolved = resolveUpdateRepository(config);
    const release = await fetchLatestAppRelease(resolved);
    if (!release) {
        return { updateAvailable: false, release: null, repository: resolved };
    }
    const updateAvailable = isVersionNewer(release.version, currentVersion);
    return { updateAvailable, release, repository: resolved };
}