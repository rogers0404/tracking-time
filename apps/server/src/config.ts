export type ServerConfig = {
  port: number;
  host: string;
  databasePath: string;
  adminToken: string;
  bodyLimit: string;
};

export function getConfig(): ServerConfig {
  return {
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? "0.0.0.0",
    databasePath: process.env.DATABASE_PATH ?? "data/local.sqlite",
    adminToken: process.env.ADMIN_TOKEN ?? "local-admin-token",
    bodyLimit: process.env.BODY_LIMIT ?? "256kb"
  };
}
