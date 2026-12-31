/** Finds, downloads and checks new versions published as GitHub releases. */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const REPOSITORY = "DaniDoneOne/Project-Nokto";
export type Release = { version: string; notes: string; name: string; url: string; sha256: string; size: number };

export const isNewer = (candidate: string, current: string) => {
  const [a, b] = [candidate, current].map((version) => version.split(".").map((part) => Number.parseInt(part, 10) || 0));
  for (let index = 0; index < 3; index += 1) if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
  return false;
};

/** The newest release, or null when it is not newer than this version. */
export async function findUpdate(current: string): Promise<Release | null> {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "NOKTO" }, signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answered HTTP ${response.status}. Try again later.`);
  const release: any = await response.json();
  const version = String(release.tag_name ?? "").replace(/^v/, "");
  if (!isNewer(version, current)) return null;
  const asset = (release.assets ?? []).find((item: any) => /^NOKTO-Setup-[\d.]+\.exe$/.test(item.name));
  const sha256 = String(asset?.digest ?? "").match(/^sha256:([0-9a-f]{64})$/)?.[1];
  if (!asset || !sha256 || !String(asset.browser_download_url).startsWith(`https://github.com/${REPOSITORY}/releases/download/`)) {
    throw new Error(`Version ${version} is out, but its installer is missing. Try again later.`);
  }
  return { version, notes: String(release.body ?? "").slice(0, 2000), name: asset.name, url: asset.browser_download_url, sha256, size: asset.size };
}

/** Downloads the installer and refuses it unless it is exactly the file that was published. */
export async function download(release: Release, folder: string, onProgress: (fraction: number) => void): Promise<string> {
  const response = await fetch(release.url, { signal: AbortSignal.timeout(15 * 60 * 1000) });
  if (!response.ok || !response.body) throw new Error(`The download failed (HTTP ${response.status}).`);
  const chunks: Uint8Array[] = [];
  let received = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
    received += chunk.length;
    onProgress(Math.min(1, received / release.size));
  }
  const file = Buffer.concat(chunks);
  if (createHash("sha256").update(file).digest("hex") !== release.sha256) throw new Error("The downloaded file is damaged or was changed, so it was not installed. Try again.");
  const path = join(folder, release.name);
  await writeFile(path, file);
  return path;
}
