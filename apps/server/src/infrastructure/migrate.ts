import { getConfig } from "../config.js";
import { migrate, openDatabase } from "./sqlite.js";

const db = openDatabase(getConfig().databasePath);
migrate(db);
db.close();
console.log(JSON.stringify({ level: "info", message: "database migrated" }));
