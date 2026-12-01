const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const { pool, databaseTarget } = require("./db");
const { initDb, loadState, saveState, resetState } = require("./persist");
const { preview, archiveYear } = require("../lib/archive");
const { gallery, skyEvents } = require("./nasa");
const { sendResetCode } = require("./mail");

const resetCodes = new Map();

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: "30mb" }));

let writeTail = Promise.resolve();

function enqueueWrite(work) {
  const run = writeTail.then(work, work);
  writeTail = run.then(
    () => {},
    () => {}
  );
  return run;
}

function validState(body) {
  return body && Array.isArray(body.users) && Array.isArray(body.products) && body.archives;
}

app.get("/api/health", async (_req, res) => {
  const state = await loadState();
  res.json({
    ok: true,
    database: process.env.PGDATABASE || "space",
    users: state.users.length,
    products: state.products.length,
  });
});

app.get("/api/state", async (_req, res, next) => {
  try {
    res.json(await loadState());
  } catch (error) {
    next(error);
  }
});

app.put("/api/state", async (req, res, next) => {
  try {
    if (!validState(req.body)) {
      res.status(400).json({ message: "Неполное состояние" });
      return;
    }
    await enqueueWrite(() => saveState(req.body));
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function roundMs(value) {
  return Math.max(1, Math.round(value));
}

async function timedQuery(sql, params) {
  const started = process.hrtime.bigint();
  await pool.query(sql, params);
  return Number(process.hrtime.bigint() - started) / 1e6;
}

async function databaseStats() {
  const size = await pool.query(`SELECT pg_database_size(current_database())::bigint AS bytes`);
  const db = await pool.query(`
    SELECT numbackends, xact_commit, xact_rollback, blks_hit, blks_read,
           tup_returned, tup_fetched, tup_inserted, tup_updated, tup_deleted,
           deadlocks, temp_bytes, conflicts
    FROM pg_stat_database
    WHERE datname = current_database()
  `);
  const activity = await pool.query(`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE state = 'active')::int AS active,
      count(*) FILTER (WHERE state = 'idle')::int AS idle
    FROM pg_stat_activity
    WHERE datname = current_database()
  `);
  const tables = await pool.query(`
    SELECT c.relname AS name,
           c.reltuples::bigint AS rows,
           pg_total_relation_size(c.oid)::bigint AS bytes,
           COALESCE(s.seq_scan, 0)::bigint AS seq_scan,
           COALESCE(s.idx_scan, 0)::bigint AS idx_scan,
           COALESCE(s.n_tup_ins, 0)::bigint AS inserts,
           COALESCE(s.n_tup_upd, 0)::bigint AS updates,
           COALESCE(s.n_tup_del, 0)::bigint AS deletes,
           COALESCE(s.n_live_tup, 0)::bigint AS live
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY pg_total_relation_size(c.oid) DESC
  `);
  const indexes = await pool.query(`
    SELECT COALESCE(sum(idx_blks_hit), 0)::bigint AS hit,
           COALESCE(sum(idx_blks_read), 0)::bigint AS read
    FROM pg_statio_user_indexes
  `);
  const row = db.rows[0] || {};
  const hits = Number(row.blks_hit || 0);
  const reads = Number(row.blks_read || 0);
  const indexHit = Number(indexes.rows[0].hit || 0);
  const indexRead = Number(indexes.rows[0].read || 0);
  return {
    bytes: Number(size.rows[0].bytes || 0),
    backends: Number(row.numbackends || 0),
    connections: activity.rows[0],
    commit: Number(row.xact_commit || 0),
    rollback: Number(row.xact_rollback || 0),
    deadlocks: Number(row.deadlocks || 0),
    conflicts: Number(row.conflicts || 0),
    tempBytes: Number(row.temp_bytes || 0),
    cacheHit: hits + reads === 0 ? 100 : Math.round((hits / (hits + reads)) * 1000) / 10,
    indexHit: indexHit + indexRead === 0 ? 100 : Math.round((indexHit / (indexHit + indexRead)) * 1000) / 10,
    tuples: {
      returned: Number(row.tup_returned || 0),
      fetched: Number(row.tup_fetched || 0),
      inserted: Number(row.tup_inserted || 0),
      updated: Number(row.tup_updated || 0),
      deleted: Number(row.tup_deleted || 0),
    },
    tables: tables.rows.map((item) => ({
      name: item.name,
      rows: Number(item.rows || 0),
      bytes: Number(item.bytes || 0),
      seqScan: Number(item.seq_scan || 0),
      idxScan: Number(item.idx_scan || 0),
      inserts: Number(item.inserts || 0),
      updates: Number(item.updates || 0),
      deletes: Number(item.deletes || 0),
      live: Number(item.live || 0),
    })),
  };
}

async function probe() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "замер_скорости" (
      "код" integer PRIMARY KEY,
      "метка" timestamptz NOT NULL DEFAULT now()
    )
  `);
  const selectMs = await timedQuery(`SELECT count(*)::int AS n FROM "пользователь"`);
  const insertMs = await timedQuery(
    `INSERT INTO "замер_скорости" ("код") VALUES (1)
     ON CONFLICT ("код") DO UPDATE SET "метка" = now()`
  );
  const updateMs = await timedQuery(`UPDATE "замер_скорости" SET "метка" = now() WHERE "код" = 1`);
  const deleteMs = await timedQuery(`DELETE FROM "замер_скорости" WHERE "код" = 1`);
  const total = selectMs + insertMs + updateMs + deleteMs;
  return {
    selectMs: roundMs(selectMs),
    insertMs: roundMs(insertMs),
    updateMs: roundMs(updateMs),
    deleteMs: roundMs(deleteMs),
    readMs: roundMs(selectMs),
    writeMs: roundMs((insertMs + updateMs + deleteMs) / 3),
    queryMs: roundMs(total / 4),
    qps: total > 0 ? Math.round((4 / total) * 1000) : 0,
    at: new Date().toISOString(),
  };
}

app.get("/api/metrics", async (_req, res, next) => {
  try {
    res.json({ stats: await databaseStats() });
  } catch (error) {
    next(error);
  }
});

app.post("/api/metrics", async (_req, res, next) => {
  try {
    const [probeResult, stats] = await Promise.all([probe(), databaseStats()]);
    res.json({ ...probeResult, stats });
  } catch (error) {
    next(error);
  }
});

app.get("/api/nasa/events", async (_req, res) => {
  try {
    res.json(await skyEvents());
  } catch (error) {
    res.status(502).json({ message: error.message || "NASA NEO недоступен", events: [] });
  }
});

app.get("/api/nasa", async (_req, res) => {
  try {
    res.json(await gallery());
  } catch (error) {
    res.status(502).json({ message: error.message || "NASA API недоступен", photos: [] });
  }
});

app.get("/api/archive", async (req, res, next) => {
  try {
    res.json(await preview(req.query.days ?? 365));
  } catch (error) {
    next(error);
  }
});

app.post("/api/archive", async (req, res, next) => {
  try {
    const result = await enqueueWrite(() => archiveYear({
      actorId: req.body?.actorId,
      actorName: req.body?.actorName,
      days: req.body?.days ?? 365,
    }));
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/forgot", async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email.includes("@")) {
      res.status(400).json({ message: "Укажите почту" });
      return;
    }
    const state = await loadState();
    const user = (state.users || []).find((item) => item.email === email);
    if (!user) {
      res.status(404).json({ message: "Пользователь с такой почтой не найден" });
      return;
    }
    if (user.blocked) {
      res.status(403).json({ message: "Учётная запись заблокирована. Восстановление недоступно." });
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    resetCodes.set(email, { code, exp: Date.now() + 15 * 60 * 1000, tries: 0 });
    const sent = await sendResetCode(email, user.name || "Здравствуйте", code);
    res.json({
      ok: true,
      message: sent.test
        ? "Письмо с кодом отправлено. Откройте его по ссылке: почтовый ящик тестовый, пока в .env не указан SMTP."
        : "Письмо с кодом отправлено на почту. Код действует 15 минут.",
      previewUrl: sent.previewUrl || "",
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/reset", async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    const password = String(req.body?.password || "");
    const pending = resetCodes.get(email);
    if (!pending || pending.exp < Date.now()) {
      resetCodes.delete(email);
      res.status(400).json({ message: "Код не найден или истёк. Запросите письмо ещё раз." });
      return;
    }
    if (pending.code !== code) {
      pending.tries += 1;
      if (pending.tries >= 5) resetCodes.delete(email);
      res.status(400).json({ message: "Неверный код" });
      return;
    }
    const updated = await enqueueWrite(async () => {
      const state = await loadState();
      const user = (state.users || []).find((item) => item.email === email);
      if (!user) {
        const error = new Error("Пользователь с такой почтой не найден");
        error.status = 404;
        throw error;
      }
      const min = Number(state.settings?.security?.minPassword) || 5;
      if (password.length < min) {
        const error = new Error(`Пароль не короче ${min} символов`);
        error.status = 400;
        throw error;
      }
      user.password = password;
      user.failedAttempts = 0;
      await saveState(state);
      return user.id;
    });
    resetCodes.delete(email);
    res.json({ ok: true, message: "Пароль изменён. Войдите с новым паролем.", userId: updated });
  } catch (error) {
    if (error.status) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    next(error);
  }
});

app.post("/api/reset", async (_req, res, next) => {
  try {
    const state = await enqueueWrite(() => resetState());
    res.json(state);
  } catch (error) {
    next(error);
  }
});

const clientDir = path.join(__dirname, "../../client/dist");
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.use((req, res, next) => {
    if (req.path.startsWith("/api")) {
      next();
      return;
    }
    res.sendFile(path.join(clientDir, "index.html"));
  });
}

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ message: error.message || "Ошибка базы" });
});

initDb()
  .then((state) => {
    app.listen(PORT, () => {
      console.log(`АстроХаб API http://localhost:${PORT}`);
      console.log(`PostgreSQL ${(process.env.PGDATABASE || "space")}: пользователей ${state.users.length}, товаров ${state.products.length}`);
    });
  })
  .catch((error) => {
    console.error(`Не удалось подключиться к PostgreSQL ${databaseTarget()}.`, error.message);
    process.exit(1);
  });
