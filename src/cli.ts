#!/usr/bin/env node
import path from "node:path";
import { loadConfig, createTargets } from "./config";
import { setupLoginSession, withAuthenticatedPage } from "./browser";
import { formatPruneSummary, pruneProfile, pruneProfiles } from "./profile-cleanup";
import { getProfileDir, hasSession } from "./session";
import { ApiCallResult, RunFilters, Target } from "./types";

async function main(): Promise<void> {
  const { command, filters } = parseArgs(process.argv.slice(2));
  const config = loadConfig();
  const targets = createTargets(config, filters);

  if (command === "auth setup") {
    await setupAuth(targets);
    return;
  }

  if (command === "run") {
    await runPatrol(targets);
    return;
  }

  if (command === "profile prune") {
    await pruneStoredProfiles(filters);
    return;
  }

  printHelp();
  process.exitCode = 1;
}

async function setupAuth(targets: Target[]): Promise<void> {
  for (const target of targets) {
    if (hasSession(target.site.siteId, target.account)) {
      console.log(`\n[skip] 既存プロファイルがあるためスキップ: ${target.site.siteId} / ${target.account}`);
      continue;
    }

    await setupLoginSession(target);
  }
}

async function pruneStoredProfiles(filters: RunFilters): Promise<void> {
  const results = pruneProfiles({
    siteId: filters.site,
    account: filters.account,
  });

  for (const result of results) {
    if (result.removedPaths.length === 0 && result.errors.length === 0) {
      continue;
    }

    console.log(
      `[prune] ${path.basename(result.profileDir)} removed=${result.removedPaths.length} freed=${formatBytes(result.freedBytes)}`,
    );

    for (const error of result.errors) {
      console.error(`[prune] ${error}`);
    }
  }

  console.log(`[prune] ${formatPruneSummary(results)}`);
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

async function runPatrol(targets: Target[]): Promise<void> {
  const results: Array<{ target: Target; tickets: unknown; granted: unknown; ok: boolean }> = [];

  for (const target of targets) {
    console.log(`\n[run] ${target.site.siteId} / ${target.account}`);

    if (!hasSession(target.site.siteId, target.account)) {
      console.error(`[skip] プロファイルがありません。先に auth setup を実行してください: ${getProfileDir(target.site.siteId, target.account)}`);
      results.push({ target, tickets: undefined, granted: undefined, ok: false });
      continue;
    }

    try {
      const runResult = await withAuthenticatedPage(target, async ({ callApi }) => {
        const bonusResult = await callApi(target.site.api.bonus);
        logApiResult("bonus", bonusResult);
        const granted = bonusResult.ok ? readPath(bonusResult.body, "granted") : undefined;

        const ticketsResult = await callApi(target.site.api.tickets);
        logApiResult("tickets", ticketsResult);

        const tickets = ticketsResult.ok
          ? readPath(ticketsResult.body, target.site.api.tickets.tickets ?? "data.tickets")
          : undefined;

        return { granted, tickets };
      });

      console.log(`[tickets] site=${target.site.siteId} account=${target.account} tickets=${formatValue(runResult.tickets)}`);
      results.push({
        target,
        tickets: runResult.tickets,
        granted: runResult.granted,
        ok: runResult.granted === true,
      });
    } catch (error) {
      console.error(`[error] ${target.site.siteId} / ${target.account}: ${formatError(error)}`);
      results.push({ target, tickets: undefined, granted: undefined, ok: false });
    }
  }

  console.log("\n[summary]");
  for (const result of results) {
    const status = result.ok ? "OK" : "NG";
    console.log(
      `${status}\tsite=${result.target.site.siteId}\taccount=${result.target.account}\tgranted=${formatValue(result.granted)}\ttickets=${formatValue(result.tickets)}`,
    );
  }
}

function logApiResult(name: string, result: ApiCallResult): void {
  const status = `${result.status} ${result.statusText}`.trim();
  const auth = result.authHeaderAdded ? " auth=bearer" : " auth=none";
  if (result.ok) {
    console.log(`[api:${name}] ok ${status}${auth} body=${formatBody(result.body)}`);
  } else {
    console.error(`[api:${name}] failed ${status}${auth} body=${formatBody(result.body)}`);
  }
}

function readPath(value: unknown, path: string): unknown {
  const normalizedValue = tryParseJson(value);
  return path.split(".").reduce<unknown>((current, key) => {
    const source = tryParseJson(current);
    if (source && typeof source === "object" && key in source) {
      return (source as Record<string, unknown>)[key];
    }
    return undefined;
  }, normalizedValue);
}

function tryParseJson(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return value;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function parseArgs(args: string[]): { command: string; filters: RunFilters } {
  const filters: RunFilters = {};
  const positional: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (arg === "--site") {
      filters.site = readOptionValue(args, i, "--site");
      i += 1;
      continue;
    }

    if (arg === "--account") {
      filters.account = readOptionValue(args, i, "--account");
      i += 1;
      continue;
    }

    positional.push(arg);
  }

  return {
    command: positional.join(" "),
    filters,
  };
}

function readOptionValue(args: string[], index: number, option: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${option} の値を指定してください。`);
  }
  return value;
}

function formatBody(body: unknown): string {
  const formatted = formatValue(body);
  return formatted.length > 500 ? `${formatted.slice(0, 497)}...` : formatted;
}

function formatValue(value: unknown): string {
  if (value === undefined) {
    return "undefined";
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function printHelp(): void {
  console.log(`Usage:
  logubo auth setup [--site SITE_ID] [--account EMAIL]
  logubo run [--site SITE_ID] [--account EMAIL]
  logubo profile prune [--site SITE_ID] [--account EMAIL]

Examples:
  npm run auth:setup
  npm run run
  npm run run -- --site MeltAI
  npm run run -- --account user@example.com
  npm run profile:prune`);
}

main().catch((error) => {
  console.error(`[fatal] ${formatError(error)}`);
  process.exitCode = 1;
});
