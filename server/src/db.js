const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { Pool } = require("pg");

function fromUrl(raw) {
  const parsed = new URL(raw);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, "") || "neondb",
  };
}

function connectionConfig() {
  const url = process.env.DATABASE_URL || "";
  const base = url.startsWith("postgres")
    ? fromUrl(url)
    : {
        host: process.env.PGHOST || "localhost",
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER || "postgres",
        password: process.env.PGPASSWORD || "123",
        database: process.env.PGDATABASE || "space",
      };
  if (String(base.host).startsWith("postgres")) {
    return connectionConfigFromPastedHost(base);
  }
  const host = String(base.host).replace("-pooler", "");
  const neon = host.includes("neon.tech");
  return {
    host,
    port: base.port,
    user: base.user,
    password: base.password,
    database: base.database,
    connectionTimeoutMillis: 10000,
    ssl: neon ? { rejectUnauthorized: false } : undefined,
  };
}

function connectionConfigFromPastedHost(base) {
  const parsed = fromUrl(base.host);
  const host = parsed.host.replace("-pooler", "");
  return {
    ...parsed,
    host,
    connectionTimeoutMillis: 10000,
    ssl: { rejectUnauthorized: false },
  };
}

const pool = new Pool(connectionConfig());

function databaseTarget() {
  const config = connectionConfig();
  return `${config.host}:${config.port}/${config.database}${config.ssl ? " ssl" : ""}`;
}

module.exports = { pool, databaseTarget };
