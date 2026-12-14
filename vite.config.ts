import path from "path";
import vuePlugin from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import * as packageJson from "./package.json";

function githubRepoFromPackage(repository: string): { owner: string; name: string } {
    const match = repository.match(/github\.com[/:]([^/]+)\/([^/.]+)/i);
    if (!match) {
        return { owner: "ryokubaka", name: "winboat" };
    }
    return { owner: match[1], name: match[2].replace(/\.git$/i, "") };
}

const updateRepo = githubRepoFromPackage(
    typeof packageJson.repository === "string"
        ? packageJson.repository
        : (packageJson.repository as { url?: string })?.url ?? "",
);

const config = defineConfig({
    root: path.join(__dirname, "src", "renderer"),
    publicDir: "public",
    server: {
        port: 8080,
    },
    define: {
        "import.meta.env.VITE_APP_VERSION": JSON.stringify(packageJson.version),
        "import.meta.env.VITE_UPDATE_REPO_OWNER": JSON.stringify(updateRepo.owner),
        "import.meta.env.VITE_UPDATE_REPO_NAME": JSON.stringify(updateRepo.name),
        open: false,
    },
    build: {
        outDir: path.join(__dirname, "build", "renderer"),
        emptyOutDir: true,
        chunkSizeWarningLimit: NaN, // Not needed for a desktop app
    },
    plugins: [
        vuePlugin({
            template: {
                compilerOptions: {
                    isCustomElement: tag => tag.startsWith("x-"),
                },
            },
        }),
    ],
    resolve: {
        alias: {
            path: "path-browserify",
        },
    },
});

export default config;
