export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiDefinition = {
  method: ApiMethod;
  url: string;
  headers?: Record<string, string>;
  tickets?: string;
};

export type SiteConfig = {
  siteId: string;
  baseUrl: string;
  api: {
    logout?: ApiDefinition;
    bonus: ApiDefinition;
    tickets: ApiDefinition;
  };
};

export type AppConfig = {
  sites: SiteConfig[];
  accounts: string[];
};

export type RunFilters = {
  site?: string;
  account?: string;
};

export type Target = {
  site: SiteConfig;
  account: string;
};

export type ApiCallResult = {
  ok: boolean;
  status: number;
  statusText: string;
  authHeaderAdded: boolean;
  body: unknown;
};
