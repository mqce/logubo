import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { chromium } from "playwright";
import type { BrowserContext, Page } from "playwright";
import { ApiCallResult, ApiDefinition, Target } from "./types";
import { pruneProfile } from "./profile-cleanup";
import { ensureProfileRoot, getProfileDir } from "./session";

export async function setupLoginSession(target: Target): Promise<void> {
  ensureProfileRoot();

  const profileDir = getProfileDir(target.site.siteId, target.account);
  const context = await chromium.launchPersistentContext(profileDir, getLaunchOptions(false));
  const page = await context.newPage();

  try {
    console.log(`\n[auth] ${target.site.siteId} / ${target.account}`);
    console.log("通常Chromeの専用プロファイルで開きます。Googleログイン完了後、このターミナルでEnterを押してください。");

    await page.goto(target.site.baseUrl, { waitUntil: "domcontentloaded" });
    await waitForEnter();

    console.log(`[auth] プロファイルを保存しました: ${profileDir}`);
    pruneProfileAfterUse(profileDir);
  } finally {
    await context.close();
  }
}

export async function withAuthenticatedPage<T>(
  target: Target,
  callback: (pageApi: PageApi) => Promise<T>,
): Promise<T> {
  const profileDir = getProfileDir(target.site.siteId, target.account);
  const context = await chromium.launchPersistentContext(profileDir, getLaunchOptions(isHeadlessRun()));
  const page = await context.newPage();

  try {
    await page.goto(target.site.baseUrl, { waitUntil: "domcontentloaded" });
    await waitForPageToSettle(page);
    const accessToken = await readSupabaseAccessToken(page);

    return await callback({
      callApi: (api) => callApiWithBrowserState(context, api, accessToken),
    });
  } finally {
    await context.close();
    pruneProfileAfterUse(profileDir);
  }
}

type PageApi = {
  callApi: (api: ApiDefinition) => Promise<ApiCallResult>;
};

async function callApiWithBrowserState(
  context: BrowserContext,
  api: ApiDefinition,
  accessToken: string | undefined,
): Promise<ApiCallResult> {
  const headers = { ...(api.headers ?? {}) };
  const hasAuthorization = Object.keys(headers).some((key) => key.toLowerCase() === "authorization");

  if (accessToken && !hasAuthorization) {
    headers.authorization = `Bearer ${accessToken}`;
  }

  const response = await context.request.fetch(api.url, {
    method: api.method,
    headers,
  });
  const text = await response.text();
  const body = parseResponseBody(text);

  return {
    ok: response.ok(),
    status: response.status(),
    statusText: response.statusText(),
    authHeaderAdded: Boolean(accessToken && !hasAuthorization),
    body,
  };
}

async function waitForPageToSettle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => undefined);
}

async function readSupabaseAccessToken(page: Page): Promise<string | undefined> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await page.evaluate(() => {
        function findSupabaseAccessToken(): string | undefined {
          for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (!key || !key.startsWith("sb-") || !key.includes("auth-token")) {
              continue;
            }

            const raw = localStorage.getItem(key);
            if (!raw) {
              continue;
            }

            try {
              const parsed = JSON.parse(raw) as unknown;
              const token = readAccessToken(parsed);
              if (token) {
                return token;
              }
            } catch {
              continue;
            }
          }

          return undefined;
        }

        function readAccessToken(value: unknown): string | undefined {
          if (!value || typeof value !== "object") {
            return undefined;
          }

          const record = value as Record<string, unknown>;
          if (typeof record.access_token === "string") {
            return record.access_token;
          }

          if (record.currentSession) {
            return readAccessToken(record.currentSession);
          }

          if (record.session) {
            return readAccessToken(record.session);
          }

          return undefined;
        }

        return findSupabaseAccessToken();
      });
    } catch (error) {
      if (attempt === 1 || page.isClosed()) {
        return undefined;
      }

      await page.waitForLoadState("domcontentloaded", { timeout: 5000 }).catch(() => undefined);
    }
  }

  return undefined;
}

function parseResponseBody(text: string): unknown {
  if (text.length === 0) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function waitForEnter(): Promise<void> {
  const readline = createInterface({ input, output });
  try {
    await readline.question("ログイン完了後、Enterを押してください...");
  } finally {
    readline.close();
  }
}

function getLaunchOptions(headless: boolean) {
  return {
    channel: process.env.LOGUBO_BROWSER_CHANNEL || "chrome",
    headless,
    args: ["--disable-blink-features=AutomationControlled"],
  };
}

function isHeadlessRun(): boolean {
  return process.env.LOGUBO_HEADLESS !== "false";
}

function pruneProfileAfterUse(profileDir: string): void {
  const result = pruneProfile(profileDir);
  if (result.removedPaths.length === 0) {
    return;
  }

  const freed = formatPruneBytes(result.freedBytes);
  console.log(`[prune] ${profileDir} removed=${result.removedPaths.length} freed=${freed}`);
}

function formatPruneBytes(bytes: number): string {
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
