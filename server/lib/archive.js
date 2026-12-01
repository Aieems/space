const { pool } = require("../src/db");
const { writeState } = require("../src/persist");

const CLOSED_ORDER = new Set(["fulfilled", "cancelled", "returned"]);
const CLOSED_RETURN = new Set(["approved", "rejected", "refunded"]);

function resolveCutoff(days, now = new Date()) {
  const count = Number(days);
  if (!Number.isFinite(count) || count < 0 || count > 36500) {
    throw new Error("Срок — число дней от 0 (прямо сейчас) до 36500");
  }
  return { days: count, cutoff: new Date(now.getTime() - count * 86400000) };
}

function agePhrase(days) {
  const count = Number(days);
  if (count === 0) return "на момент архивации";
  const rounded = Math.round(count);
  const mod10 = rounded % 10;
  const mod100 = rounded % 100;
  let word = "дней";
  if (mod10 === 1 && mod100 !== 11) word = "день";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = "дня";
  return `старше ${rounded} ${word}`;
}

function isOlder(value, cutoff) {
  const stamp = new Date(value || 0).getTime();
  return Number.isFinite(stamp) && stamp < cutoff.getTime();
}

function periodEndedBefore(period, cutoff) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(period || ""));
  if (!match) return false;
  const end = new Date(Number(match[1]), Number(match[2]), 1);
  return end.getTime() < cutoff.getTime();
}

function withoutSecrets(user) {
  const copy = { ...user };
  delete copy.password;
  delete copy.email;
  return copy;
}

function selectMoves(state, cutoff) {
  const orders = (state.orders || []).filter(
    (order) => CLOSED_ORDER.has(order.status) && isOlder(order.createdAt, cutoff)
  );
  const orderIds = new Set(orders.map((order) => order.id));
  let related = 0;
  orders.forEach((order) => {
    (order.suborders || []).forEach((sub) => {
      related += 1 + (sub.items || []).length;
    });
    related += (state.returns || []).filter((item) => item.orderId === order.id).length;
  });
  const returns = (state.returns || []).filter(
    (item) => !orderIds.has(item.orderId) && CLOSED_RETURN.has(item.status) && isOlder(item.resolvedAt || item.at, cutoff)
  );
  const payouts = (state.payouts || []).filter(
    (item) => item.status === "paid" && periodEndedBefore(item.period, cutoff)
  );
  const audit = (state.audit || []).filter((item) => isOlder(item.at, cutoff));
  const logs = (state.logs || []).filter((item) => isOlder(item.at, cutoff));
  const ordered = new Set([
    ...(state.orders || []).map((order) => order.buyerId),
    ...orders.map((order) => order.buyerId),
  ]);
  const users = (state.users || []).filter((user) => {
    if (["dba", "moderator", "editor", "seller"].includes(user.role)) return false;
    if (String(user.email || "").startsWith("archived-")) return false;
    if (user.archived) return false;
    if (ordered.has(user.id)) return false;
    return Boolean(user.lastSeen) && isOlder(user.lastSeen, cutoff);
  });
  return { orders, returns, payouts, audit, logs, users, related };
}

function plan(state, cutoff = resolveCutoff(365).cutoff) {
  const moves = selectMoves(state, cutoff);
  return {
    orders: moves.orders.length,
    related: moves.related,
    audit: moves.audit.length,
    logs: moves.logs.length,
    returns: moves.returns.length,
    payouts: moves.payouts.length,
    users: moves.users.length,
  };
}

function applyMoves(state, actor, cutoff, phrase) {
  const moves = selectMoves(state, cutoff);
  const records = [];
  const push = (table, id, reason, payload) => {
    records.push({
      source_table: table,
      source_id: String(id),
      reason,
      payload,
    });
  };
  const orderIds = new Set(moves.orders.map((order) => order.id));
  moves.orders.forEach((order) => {
    (order.suborders || []).forEach((sub) => {
      const subId = `${order.id}:${sub.sellerId}`;
      (sub.items || []).forEach((item) => {
        push("позиция_заказа", `${subId}:${item.productId}`, `Связано с заказом ${phrase}`, item);
      });
      push("заказ_продавца", subId, `Связано с заказом ${phrase}`, { ...sub, orderId: order.id });
    });
    (state.returns || [])
      .filter((item) => item.orderId === order.id)
      .forEach((item) => push("возврат_спор", item.id, `Связано с заказом ${phrase}`, item));
    push("заказ", order.id, `Закрытый заказ ${phrase}`, order);
  });
  state.orders = (state.orders || []).filter((order) => !orderIds.has(order.id));
  state.returns = (state.returns || []).filter((item) => !orderIds.has(item.orderId));

  const returnIds = new Set(moves.returns.map((item) => item.id));
  moves.returns.forEach((item) => push("возврат_спор", item.id, `Закрытый возврат ${phrase}`, item));
  state.returns = state.returns.filter((item) => !returnIds.has(item.id));

  const payoutIds = new Set(moves.payouts.map((item) => item.id));
  moves.payouts.forEach((item) => push("выплата_продавцу", item.id, `Выплата ${phrase}`, item));
  state.payouts = (state.payouts || []).filter((item) => !payoutIds.has(item.id));

  const auditIds = new Set(moves.audit.map((item) => item.id));
  moves.audit.forEach((item) => push("аудит", item.id, `Журнал ${phrase}`, item));
  state.audit = (state.audit || []).filter((item) => !auditIds.has(item.id));

  const logIds = new Set(moves.logs.map((item) => item.id));
  moves.logs.forEach((item) => push("журнал", item.id, `Журнал ${phrase}`, item));
  state.logs = (state.logs || []).filter((item) => !logIds.has(item.id));

  moves.users.forEach((user) => {
    if (user.id === actor.id) return;
    push("пользователь", user.id, `Нет заказов и входов: ${phrase}`, withoutSecrets(user));
    user.email = `archived-${user.id}@astrohub.local`;
    user.password = "";
    user.blocked = true;
    user.archived = true;
    user.blockReason = `Учётная запись архивирована: нет заказов и входов (${phrase}).`;
  });
  return records;
}

async function ensureTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS archived_records (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      source_table text NOT NULL,
      source_id text NOT NULL,
      reason text NOT NULL,
      payload jsonb NOT NULL,
      archived_by text,
      archived_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function listRecords(client) {
  const { rows } = await client.query(`
    SELECT id, source_table, source_id, reason, archived_by, archived_at
    FROM archived_records
    ORDER BY archived_at DESC, id DESC
    LIMIT 200
  `);
  return rows;
}

async function preview(days = 365) {
  const chosen = resolveCutoff(days);
  const client = await pool.connect();
  try {
    await ensureTable(client);
    const { rows } = await client.query(`SELECT "данные" FROM "снимок" WHERE id = 1`);
    const state = rows[0]?.данные || { orders: [], audit: [], logs: [], returns: [], payouts: [], users: [] };
    const records = await listRecords(client);
    return { plan: plan(state, chosen.cutoff), records, days: chosen.days, label: agePhrase(chosen.days) };
  } finally {
    client.release();
  }
}

async function archiveYear({ actorId, actorName, days = 365 }) {
  const chosen = resolveCutoff(days);
  const phrase = agePhrase(chosen.days);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureTable(client);
    const { rows } = await client.query(`SELECT "данные" FROM "снимок" WHERE id = 1 FOR UPDATE`);
    if (!rows.length) throw new Error("Снимок базы не найден");
    const state = rows[0].данные;
    const records = applyMoves(state, { id: actorId, name: actorName }, chosen.cutoff, phrase);
    for (const record of records) {
      await client.query(
        `INSERT INTO archived_records (source_table, source_id, reason, payload, archived_by)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [record.source_table, record.source_id, record.reason, JSON.stringify(record.payload), actorName || actorId || "администратор"]
      );
    }
    if (records.length) await writeState(client, state);
    const archived = await listRecords(client);
    await client.query("COMMIT");
    return {
      state,
      moved: records.length,
      plan: plan(state, chosen.cutoff),
      records: archived,
      days: chosen.days,
      label: phrase,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { preview, archiveYear, plan };
