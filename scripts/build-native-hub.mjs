/** Reproducible credential-free native entrypoint; never submits or uploads. */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = join(root, "artifacts/manifest"), api = join(root, "artifacts/api-server");
const requireFrontend = createRequire(join(frontend, "package.json"));
const requireApi = createRequire(join(api, "package.json"));
const { build } = await import(requireFrontend.resolve("vite"));
const { default: react } = await import(requireFrontend.resolve("@vitejs/plugin-react"));
const { default: tailwind } = await import(requireFrontend.resolve("@tailwindcss/vite"));
const { default: sharp } = await import(requireApi.resolve("sharp"));
const { transform } = await import(requireApi.resolve("esbuild"));
export async function buildNativeHub(output = join(root, "generated-artifacts/manifest-native-hub")) {
  const config = JSON.parse(await readFile(join(frontend, "native-hub.config.json"), "utf8"));
  const url = new URL(config.origin);
  if (url.protocol !== "https:" || url.origin !== config.origin) throw Error("Configure the exact published HTTPS origin before packing.");
  const assets = join(output, "dist");
  await mkdir(output, { recursive: true });
  const previousNodeEnv = process.env.NODE_ENV;
  // Vite's JSX transform and conditional dependency resolution also use NODE_ENV.
  // A define alone does not prevent jsxDEV imports in a development workflow.
  process.env.NODE_ENV = "production";
  try {
  await build({ configFile: false, mode: "production", root: frontend, base: "./", plugins: [react(), tailwind({ optimize: false })],
    define: { "import.meta.env.BASE_URL": JSON.stringify("/"), "import.meta.env.DEV": "false",
      "process.env.NODE_ENV": JSON.stringify("production") },
    resolve: { alias: { "@": join(frontend, "src") }, dedupe: ["react", "react-dom"] },
    build: { outDir: assets, emptyOutDir: true, sourcemap: false, minify: true,
      lib: { entry: join(frontend, "src/native-hub/main.tsx"), formats: ["es"], fileName: () => "hub.js", cssFileName: "hub" },
      rollupOptions: { output: { chunkFileNames: "chunks/[name]-[hash].js" } } } });
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
  // No font-provider request or additional network permission in the native package.
  for (const name of await readdir(assets, { recursive: true })) if (name.endsWith(".css")) {
    const text = await readFile(join(assets, name), "utf8");
    // Vite may emit url(...) or minified quoted @import syntax.
    const css = text.replace(/@import\s*(?:"https:\/\/fonts\.googleapis\.com[^"]*"|'https:\/\/fonts\.googleapis\.com[^']*'|url\([^)]*fonts\.googleapis\.com[^)]*\))\s*;/g, "");
    // Font URLs contain semicolons: stopping at the first one leaves invalid CSS.
    await transform(css, { loader: "css", logLevel: "silent", logOverride: { "css-syntax-error": "error" } });
    await writeFile(join(assets, name), css);
  } else if (name.endsWith(".js")) {
    const text = await readFile(join(assets, name), "utf8");
    if (text.includes("process.env.NODE_ENV") || text.includes(".jsxDEV(")) throw Error("Native browser bundle contains a development-only runtime dependency.");
  }
  await writeFile(join(assets, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manifest Hub</title><link rel="stylesheet" href="./hub.css"></head><body><div id="root"></div><script type="module" src="./hub.js"></script></body></html>`);
  const manifest = { package_id: config.packageId, edition: "202601", name: "Manifest Hub", version: config.version,
    min_sdk_version: "0.0.16", min_app_version: "2.2.10", entrypoint: "index.html", supported_languages: ["en"],
    permissions: [{ name: "network", desc: "Connect to your owner-approved Manifest session for private apps, transcription and already-granted services.", whitelist: [config.origin] },
      { name: "g2-microphone", desc: "Record only after explicit pairing consent and a Speak gesture. Stop sends audio for transcription; no always-on recording." }] };
  await writeFile(join(output, "app.json"), JSON.stringify(manifest, null, 2));
  await sharp(Buffer.from(`<svg width="24" height="24" xmlns="http://www.w3.org/2000/svg"><rect width="24" height="24" fill="black"/><path d="M3 20V5h4l5 8 5-8h4v15h-4V12l-5 8-5-8v8z" fill="white"/></svg>`)).png().toFile(join(output, "icon.png"));
  await writeFile(join(output, "app-listing.json"), JSON.stringify({ name: manifest.name, tagline: "Speak private personal tools into your glasses",
    description: "Owner-paired Manifest Hub for creating, editing, saving, launching and operating private schema-validated apps. Google Calendar requires separate companion OAuth and app grants; writes require one-use review. Online service required. Native hardware verification pending.",
    icon: "icon.png", needsOwnerReview: true }, null, 2));
  await writeFile(join(output, "PRIVACY.md"), `# Manifest Hub privacy\n\nThis package contains no account, API or OAuth credentials, private apps, records or audio. Its only network origin is ${config.origin}.\nA signed-in owner approves a five-minute single-use code; the one-hour revocable session is held in memory, never host/browser storage. Re-pair after closing the host. The SDK does not document encrypted credential storage, so none is assumed.\nOptional microphone consent is off by default during approval. Speak explicitly starts G2 recording, Stop or twenty seconds ends it; audio is sent to Manifest/OpenAI for transcription, not retained as an audio file. Existing app records and relevant command context are sent to the configured AI service. No always-on mic, wake word, public submission or new integration grants. Google OAuth/new permissions require companion handoff. Revoke device sessions in /pair-device.\nSDK event fixtures and official packing are not physical microphone verification.\n`);
  const cliPackage = requireApi.resolve("@evenrealities/evenhub-cli/package.json");
  const cli = JSON.parse(await readFile(cliPackage, "utf8"));
  const binary = join(dirname(cliPackage), typeof cli.bin === "string" ? cli.bin : cli.bin.evenhub);
  const result = execFileSync(process.execPath, [binary, "pack", join(output, "app.json"), assets, "--sdk-ver", "0.0.16", "-o", join(output, "Manifest-Hub.ehpk")],
    { encoding: "utf8", timeout: 60_000 });
  console.log(result.trim());
  console.log("Native Hub package:", join(output, "Manifest-Hub.ehpk"));
  return output;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildNativeHub();
