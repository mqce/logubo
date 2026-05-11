import fs from "node:fs";
import path from "node:path";
import { AppConfig, RunFilters, SiteConfig, Target } from "./types";

const CONFIG_PATH = path.resolve(process.cwd(), "config", "sites.jsonc");

export function loadConfig(configPath = CONFIG_PATH): AppConfig {
  const raw = fs.readFileSync(configPath, "utf8");
  const parsed = JSON.parse(stripJsonComments(raw)) as Partial<AppConfig>;

  if (!Array.isArray(parsed.sites) || parsed.sites.length === 0) {
    throw new Error("config/sites.jsonc の sites が空、または配列ではありません。");
  }

  if (!Array.isArray(parsed.accounts) || parsed.accounts.length === 0) {
    throw new Error("config/sites.jsonc の accounts が空、または配列ではありません。");
  }

  for (const site of parsed.sites) {
    validateSite(site);
  }

  for (const account of parsed.accounts) {
    if (typeof account !== "string" || account.trim() === "") {
      throw new Error("config/sites.jsonc の accounts に空のアカウントがあります。");
    }
  }

  return parsed as AppConfig;
}

function stripJsonComments(input: string): string {
  let out = "";
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const next = input[i + 1];

    if (inLineComment) {
      if (char === "\n" || char === "\r") {
        inLineComment = false;
        out += char;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
      out += char;
      continue;
    }

    if (char === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }

    out += char;
  }

  return out;
}

export function createTargets(config: AppConfig, filters: RunFilters): Target[] {
  const sites = filters.site
    ? config.sites.filter((site) => site.siteId === filters.site)
    : config.sites;
  const accounts = filters.account
    ? config.accounts.filter((account) => account === filters.account)
    : config.accounts;

  if (sites.length === 0) {
    throw new Error(`対象サイトが見つかりません: ${filters.site}`);
  }

  if (accounts.length === 0) {
    throw new Error(`対象アカウントが見つかりません: ${filters.account}`);
  }

  return sites.flatMap((site) => accounts.map((account) => ({ site, account })));
}

function validateSite(site: unknown): asserts site is SiteConfig {
  if (!site || typeof site !== "object") {
    throw new Error("config/sites.jsonc の sites に不正なサイト定義があります。");
  }

  const candidate = site as Partial<SiteConfig>;
  if (typeof candidate.siteId !== "string" || candidate.siteId.trim() === "") {
    throw new Error("siteId が未設定のサイトがあります。");
  }

  if (typeof candidate.baseUrl !== "string" || candidate.baseUrl.trim() === "") {
    throw new Error(`${candidate.siteId} の baseUrl が未設定です。`);
  }

  if (!candidate.api?.bonus?.url || !candidate.api?.tickets?.url) {
    throw new Error(`${candidate.siteId} の api.bonus または api.tickets が未設定です。`);
  }
}
