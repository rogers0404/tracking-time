export type ServerConfig = {
  port: number;
  host: string;
  databasePath: string;
  adminToken: string;
  bodyLimit: string;
  localAuthEnabled: boolean;
};

export function getConfig(): ServerConfig {
  const localAuthEnabled = process.env.LOCAL_AUTH_ENABLED === "true";
  const host = process.env.HOST ?? "127.0.0.1";
  const adminToken = process.env.ADMIN_TOKEN;
  if (localAuthEnabled && !isLoopbackHost(host)) throw new Error("LOCAL_AUTH_ENABLED may only be used with a loopback HOST. Use a real authentication provider before exposing the API.");
  if (!localAuthEnabled) throw new Error("No production authentication provider is configured. Set LOCAL_AUTH_ENABLED=true only for loopback local development.");
  if (adminToken !== undefined && adminToken.length < 32) throw new Error("ADMIN_TOKEN must contain at least 32 characters.");
  return {
    port: Number(process.env.PORT ?? 3000),
    host,
    databasePath: process.env.DATABASE_PATH ?? "data/local.sqlite",
    adminToken: adminToken ?? "local-development-admin-token-change-me",
    bodyLimit: process.env.BODY_LIMIT ?? "256kb",
    localAuthEnabled
  };
}

function isLoopbackHost(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}
