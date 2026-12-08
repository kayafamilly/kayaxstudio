import nextEnv from "@next/env";
import Database from "better-sqlite3";
import { load } from "sqlite-vec";
import { GoogleGenAI } from "@google/genai";

nextEnv.loadEnvConfig(process.cwd(), false);
const database = new Database(":memory:");
load(database);
database.exec("CREATE VIRTUAL TABLE test_fts USING fts5(text); CREATE TABLE test_vectors(id INTEGER PRIMARY KEY, vector BLOB NOT NULL)");
database.prepare("INSERT INTO test_fts(rowid,text) VALUES(1,?)").run("ancien devis atelier");
if (!database.prepare("SELECT rowid FROM test_fts WHERE test_fts MATCH 'devis'").get()) throw new Error("FTS5_UNAVAILABLE");
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const response = await ai.models.embedContent({ model: "gemini-embedding-2", contents: [
  { parts: [{ text: "task: retrieval_document | ancien devis atelier" }] },
  { parts: [{ text: "task: retrieval_document | réunion de projet" }] },
], config: { outputDimensionality: 768 } });
if (response.embeddings?.length !== 2 || response.embeddings.some((item) => item.values?.length !== 768)) throw new Error("EMBEDDING_BATCH_FAILED");
const vector = Buffer.from(new Float32Array(response.embeddings[0].values).buffer);
database.prepare("INSERT INTO test_vectors(id,vector) VALUES(1,?)").run(vector);
const distance = database.prepare("SELECT vec_distance_cosine(vector, ?) AS distance FROM test_vectors WHERE id=1").get(vector).distance;
if (Math.abs(distance) > 0.0001) throw new Error("VECTOR_SEARCH_FAILED");
console.log(JSON.stringify({ sqliteVec: database.prepare("SELECT vec_version() AS version").get().version, fts5: true, embeddingDimensions: 768, batch: 2 }));
database.close();
