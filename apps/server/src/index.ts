import { getConfig } from "./config.js";
import { createApp } from "./interfaces/http.js";
import {
  migrate,
  openDatabase,
  seed,
  SqliteAppStatusRepository,
  SqliteEventRepository,
  SqliteLocationRepository,
  SqliteProjectRepository,
  SqliteUserRepository
} from "./infrastructure/sqlite.js";

const config = getConfig();
const db = openDatabase(config.databasePath);
migrate(db);
seed(db);

const services = {
  clock: { now: () => new Date() },
  events: new SqliteEventRepository(db),
  projects: new SqliteProjectRepository(db),
  locations: new SqliteLocationRepository(db),
  appStatus: new SqliteAppStatusRepository(db)
};
const users = new SqliteUserRepository(db);

createApp(config, services, users).listen(config.port, config.host, () => {
  console.log(JSON.stringify({ level: "info", message: "tracking API started", host: config.host, port: config.port }));
});
