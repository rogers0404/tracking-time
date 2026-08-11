import { getConfig } from "../config.js";
import { migrate, openDatabase, seed } from "./sqlite.js";

const db = openDatabase(getConfig().databasePath);
migrate(db);
seed(db);
db.close();
console.log(JSON.stringify({ level: "info", message: "database seeded" }));
