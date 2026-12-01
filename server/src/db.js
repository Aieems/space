const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { Pool } = require("pg");

const host = process.env.PGHOST || "localhost";

const pool = new Pool({
  host,
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD || "123",
  database: process.env.PGDATABASE || "space",
  ssl: host.includes("neon.tech") ? { rejectUnauthorized: false } : undefined,
});

module.exports = { pool };
