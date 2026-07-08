import fs from "node:fs";
import path from "node:path";

const PROFILE_DIR = path.resolve(process.cwd(), ".logubo", "profiles");

export function getProfileDir(siteId: string, account: string): string {
  return path.join(PROFILE_DIR, `${sanitizeFilePart(siteId)}__${sanitizeFilePart(account)}`);
}

export function hasSession(siteId: string, account: string): boolean {
  return fs.existsSync(getProfileDir(siteId, account));
}

export function ensureProfileRoot(): void {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
}

export function listProfileDirs(): string[] {
  if (!fs.existsSync(PROFILE_DIR)) {
    return [];
  }

  return fs
    .readdirSync(PROFILE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(PROFILE_DIR, entry.name))
    .sort((left, right) => left.localeCompare(right));
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_");
}
