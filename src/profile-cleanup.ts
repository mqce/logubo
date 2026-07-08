import fs from "node:fs";
import path from "node:path";
import { getProfileDir, listProfileDirs } from "./session";

const PROFILE_ROOT_REMOVABLE_DIRS = [
  "GrShaderCache",
  "ShaderCache",
  "GraphiteDawnCache",
  "GPUPersistentCache",
  "Snapshots",
  "segmentation_platform",
  "Crashpad",
  "Safe Browsing",
  "component_crx_cache",
  "extensions_crx_cache",
] as const;

const DEFAULT_PROFILE_REMOVABLE_DIRS = [
  "Cache",
  "Code Cache",
  "GPUCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
  "History",
  "Favicons",
  "Sessions",
  "AutofillAiModelCache",
  "AutofillStrikeDatabase",
  "blob_storage",
  "BudgetDatabase",
  "chrome_cart_db",
  "commerce_subscription_db",
  "discount_infos_db",
  "discounts_db",
  "parcel_tracking_db",
  "Feature Engagement Tracker",
  "GCM Store",
  "Extension Rules",
  "Extension Scripts",
  "Extension State",
  "Accounts",
  "Shared Dictionary",
  "Site Characteristics Database",
  "PersistentOriginTrials",
  "Safe Browsing Network",
  "Segmentation Platform",
  "ClientCertificates",
  "Service Worker",
] as const;

const DEFAULT_PROFILE_REMOVABLE_FILES = ["History-journal", "Favicons-journal"] as const;

export type PruneResult = {
  profileDir: string;
  removedPaths: string[];
  freedBytes: number;
  errors: string[];
};

export function pruneProfile(profileDir: string): PruneResult {
  const result: PruneResult = {
    profileDir,
    removedPaths: [],
    freedBytes: 0,
    errors: [],
  };

  if (!fs.existsSync(profileDir)) {
    return result;
  }

  for (const relativePath of PROFILE_ROOT_REMOVABLE_DIRS) {
    removeRelativePath(profileDir, relativePath, result);
  }

  const defaultDir = path.join(profileDir, "Default");
  for (const relativePath of DEFAULT_PROFILE_REMOVABLE_DIRS) {
    removeRelativePath(defaultDir, relativePath, result);
  }

  for (const fileName of DEFAULT_PROFILE_REMOVABLE_FILES) {
    removeRelativePath(defaultDir, fileName, result);
  }

  return result;
}

export function pruneProfiles(filters?: { siteId?: string; account?: string }): PruneResult[] {
  const profileDirs = listProfileDirs().filter((profileDir) => matchesProfileFilter(profileDir, filters));
  return profileDirs.map((profileDir) => pruneProfile(profileDir));
}

export function formatPruneSummary(results: PruneResult[]): string {
  const totalFreed = results.reduce((sum, result) => sum + result.freedBytes, 0);
  const totalRemoved = results.reduce((sum, result) => sum + result.removedPaths.length, 0);
  const totalErrors = results.reduce((sum, result) => sum + result.errors.length, 0);

  return `profiles=${results.length} removed=${totalRemoved} freed=${formatBytes(totalFreed)} errors=${totalErrors}`;
}

function matchesProfileFilter(
  profileDir: string,
  filters?: { siteId?: string; account?: string },
): boolean {
  if (!filters?.siteId && !filters?.account) {
    return true;
  }

  const profileName = path.basename(profileDir);
  const separatorIndex = profileName.indexOf("__");
  if (separatorIndex < 0) {
    return false;
  }

  const siteId = profileName.slice(0, separatorIndex);
  const account = profileName.slice(separatorIndex + 2);

  if (filters.siteId && siteId !== filters.siteId) {
    return false;
  }

  if (filters.account) {
    const expectedDir = getProfileDir(filters.siteId ?? siteId, filters.account);
    if (path.basename(expectedDir) !== profileName) {
      return false;
    }
  }

  return true;
}

function removeRelativePath(baseDir: string, relativePath: string, result: PruneResult): void {
  const targetPath = path.join(baseDir, relativePath);
  if (!fs.existsSync(targetPath)) {
    return;
  }

  try {
    const size = measurePathSize(targetPath);
    fs.rmSync(targetPath, { recursive: true, force: true });
    result.removedPaths.push(targetPath);
    result.freedBytes += size;
  } catch (error) {
    result.errors.push(`${targetPath}: ${formatError(error)}`);
  }
}

function measurePathSize(targetPath: string): number {
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) {
    return stat.size;
  }

  let total = 0;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    const childPath = path.join(targetPath, entry.name);
    total += measurePathSize(childPath);
  }
  return total;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ["KB", "MB", "GB"] as const;
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
