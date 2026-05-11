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

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_");
}
