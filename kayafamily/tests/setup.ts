import { openDatabase, setDatabase } from "../lib/db";

/** Fresh seeded in-memory database for each test file. */
export function freshDb() {
  const db = openDatabase(":memory:");
  setDatabase(db);
  return db;
}
