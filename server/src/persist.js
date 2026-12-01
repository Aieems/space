const fs = require("fs");
const path = require("path");
const { pool } = require("./db");

const ROLE_RU = {
  dba: "Администратор",
  moderator: "Модератор",
  editor: "Редактор",
  seller: "Продавец",
  buyer: "Покупатель",
  reader: "Читатель",
};

const ORDER_RU = {
  created: "Создан",
  paid: "Оплачен",
  fulfilled: "Выполнен",
  cancelled: "Отменён",
  returned: "Возвращён",
};

const PRODUCT_RU = {
  draft: "Черновик",
  moderation: "На модерации",
  published: "Опубликован",
  unpublished: "Снят с публикации",
};

const RETURN_RU = {
  requested: "Заявлен",
  review: "На рассмотрении",
  approved: "Одобрен",
  rejected: "Отклонён",
  refunded: "Деньги возвращены",
};

const ARTICLE_RU = {
  draft: "черновик",
  moderation: "на_модерации",
  published: "опубликована",
  scheduled: "отложена",
  unpublished: "снята",
};

const COMMENT_RU = {
  visible: "опубликован",
  pending: "на_модерации",
  hidden: "скрыт",
};

function ru(map, value) {
  return map[value] || value || null;
}

function ts(value) {
  return value || null;
}

function loginsOf(users) {
  const used = new Set();
  return new Map(
    users.map((user) => {
      let login = String(user.email || user.id).split("@")[0];
      if (used.has(login)) login = `${login}-${user.id}`;
      used.add(login);
      return [user.id, login];
    })
  );
}

async function insertRows(client, table, columns, rows) {
  if (!rows.length) return;
  const values = [];
  const groups = rows.map((row) => {
    const placeholders = columns.map((column, index) => {
      values.push(row[index] === undefined ? null : row[index]);
      const token = `$${values.length}`;
      return column.endsWith(":jsonb") ? `${token}::jsonb` : token;
    });
    return `(${placeholders.join(", ")})`;
  });
  const cols = columns.map((name) => `"${name.replace(/:jsonb$/, "")}"`).join(", ");
  await client.query(`INSERT INTO "${table}" (${cols}) VALUES ${groups.join(", ")}`, values);
}

async function mirror(client, state) {
  const sellers = state.sellers || [];
  const users = state.users || [];
  const sellerIds = new Set(sellers.map((item) => item.id));
  const userIds = new Set(users.map((item) => item.id));
  const logins = loginsOf(users);
  const names = new Map(users.map((item) => [item.name, item.id]));

  await insertRows(
    client,
    "продавец",
    ["код", "название", "вид", "договор", "ставка_комиссии", "статус"],
    sellers.map((item) => [
      item.id,
      item.name,
      item.kind,
      item.contract,
      item.commissionRate,
      item.status === "active" ? "активен" : item.status,
    ])
  );

  await insertRows(
    client,
    "пользователь",
    [
      "код_пользователя",
      "имя",
      "логин",
      "электронная_почта",
      "пароль",
      "роль",
      "заблокирован",
      "телефон",
      "город",
      "код_продавца",
      "предпочтения:jsonb",
    ],
    users.map((item) => [
      item.id,
      item.name,
      logins.get(item.id),
      item.email,
      item.password ?? "astro",
      ru(ROLE_RU, item.role),
      Boolean(item.blocked),
      item.phone || null,
      item.city || null,
      item.sellerId && sellerIds.has(item.sellerId) ? item.sellerId : null,
      JSON.stringify(item.preferences || []),
    ])
  );

  const events = state.events || [];
  const eventIds = new Set(events.map((item) => item.id));
  await insertRows(
    client,
    "астрономическое_событие",
    ["код_события", "название", "тип_события", "дата_начала", "дата_окончания", "описание"],
    events.map((item) => [item.id, item.title, item.category, item.date, null, item.description || null])
  );

  const photos = state.photos || [];
  const photoIds = new Set(photos.map((item) => item.id));
  await insertRows(
    client,
    "медиа_контент_nasa",
    ["код_медиа", "название", "описание", "дата_получения", "источник", "тон", "код_события", "код_статьи"],
    photos.map((item) => [
      item.id,
      item.title,
      item.description || null,
      item.date || null,
      item.source || null,
      item.tone || null,
      null,
      item.articleId || null,
    ])
  );

  const articles = state.articles || [];
  const articleIds = new Set(articles.filter((item) => userIds.has(item.authorId)).map((item) => item.id));
  await insertRows(
    client,
    "статья",
    [
      "код_статьи",
      "код_редактора",
      "вид",
      "заголовок",
      "лид",
      "содержание",
      "статус_публикации",
      "дата_публикации",
      "коды_товаров:jsonb",
      "коды_фото:jsonb",
      "прочтения",
      "читатели:jsonb",
      "покупки_из_текста",
      "версия",
      "версии:jsonb",
      "причина_отказа",
    ],
    articles
      .filter((item) => userIds.has(item.authorId))
      .map((item) => [
        item.id,
        item.authorId,
        item.kind || "article",
        item.title,
        item.lead || null,
        item.body || "",
        ru(ARTICLE_RU, item.status),
        ts(item.publishAt),
        JSON.stringify(item.productIds || []),
        JSON.stringify(item.photoIds || []),
        item.reads || 0,
        JSON.stringify(item.readerIds || []),
        item.purchases || 0,
        item.version || 1,
        JSON.stringify(item.versions || []),
        item.rejectReason || null,
      ])
  );

  const articleMedia = [];
  articles.forEach((article) => {
    (article.photoIds || []).forEach((photoId) => {
      if (photoIds.has(photoId) && articleIds.has(article.id)) {
        articleMedia.push([article.id, photoId]);
      }
    });
  });
  await insertRows(client, "статья_медиа", ["код_статьи", "код_медиа"], articleMedia);

  await insertRows(
    client,
    "комментарий",
    ["код_комментария", "код_статьи", "код_пользователя", "имя_автора", "текст", "дата_создания", "статус"],
    (state.comments || [])
      .filter((item) => articleIds.has(item.articleId))
      .map((item) => [
        item.id,
        item.articleId,
        names.get(item.authorName) || null,
        item.authorName,
        item.text,
        ts(item.at) || new Date().toISOString(),
        ru(COMMENT_RU, item.status),
      ])
  );

  await insertRows(
    client,
    "модерация_статьи",
    ["код_проверки", "код_статьи", "код_модератора", "статус", "причина_решения", "дата_решения"],
    articles
      .filter((item) => articleIds.has(item.id) && item.status !== "draft")
      .map((item) => [
        `MS-${item.id}`,
        item.id,
        userIds.has("U-MOD") ? "U-MOD" : null,
        item.status === "moderation" ? "на_рассмотрении" : item.rejectReason ? "отклонена" : "одобрена",
        item.rejectReason || null,
        ts(item.publishAt),
      ])
  );

  const promos = state.promos || [];
  const promoCodes = new Set(promos.map((item) => item.code));
  await insertRows(
    client,
    "купон",
    [
      "код_купона",
      "код_события",
      "код_создателя",
      "промокод",
      "процент_скидки",
      "минимум_корзины",
      "лимит_использования",
      "использовано",
      "активен",
      "действует_до",
      "пользователи:jsonb",
    ],
    promos.map((item) => [
      item.code,
      eventIds.has(item.eventId) ? item.eventId : null,
      userIds.has("U-ED") ? "U-ED" : null,
      item.code,
      item.percent,
      item.minCart || 0,
      item.limit,
      item.used || 0,
      item.active !== false,
      item.expires || null,
      JSON.stringify(item.users || []),
    ])
  );

  const products = state.products || [];
  const productIds = new Set(products.filter((item) => sellerIds.has(item.sellerId)).map((item) => item.id));
  await insertRows(
    client,
    "товар",
    [
      "код_товара",
      "артикул",
      "код_продавца",
      "название",
      "описание",
      "цена",
      "остаток",
      "резерв",
      "категория",
      "признак_хрупкости",
      "комментарий_к_товару",
      "статус",
      "версия",
      "версии:jsonb",
      "причина_отказа",
    ],
    products
      .filter((item) => sellerIds.has(item.sellerId))
      .map((item) => [
        item.id,
        item.sku,
        item.sellerId,
        item.name,
        item.description || null,
        item.price,
        item.stock,
        item.reserved || 0,
        item.category,
        Boolean(item.fragile),
        item.comment || null,
        ru(PRODUCT_RU, item.status),
        item.version || 1,
        JSON.stringify(item.versions || []),
        item.rejectReason || null,
      ])
  );

  await insertRows(
    client,
    "атрибуты_мерча",
    ["код_товара", "размер", "материал"],
    products
      .filter((item) => item.category === "merch" && productIds.has(item.id) && sellerIds.has(item.sellerId))
      .map((item) => [item.id, item.attrs?.size || "—", item.attrs?.material || "—"])
  );

  await insertRows(
    client,
    "атрибуты_оптики",
    ["код_товара", "апертура", "фокусное_расстояние", "тип_оптической_схемы"],
    products
      .filter(
        (item) =>
          item.category !== "merch" &&
          sellerIds.has(item.sellerId) &&
          Number(item.attrs?.aperture) > 0 &&
          Number(item.attrs?.focal) > 0 &&
          item.attrs?.scheme
      )
      .map((item) => [item.id, item.attrs.aperture, item.attrs.focal, item.attrs.scheme])
  );

  await insertRows(
    client,
    "модерация_товара",
    ["код_проверки", "код_товара", "код_модератора", "статус", "причина_решения", "дата_решения"],
    products
      .filter((item) => sellerIds.has(item.sellerId) && item.status !== "draft")
      .map((item) => [
        `MP-${item.id}`,
        item.id,
        userIds.has("U-MOD") ? "U-MOD" : null,
        item.status === "moderation" ? "на_рассмотрении" : item.rejectReason ? "отклонена" : "одобрена",
        item.rejectReason || null,
        null,
      ])
  );

  const orders = state.orders || [];
  const orderIds = new Set(orders.map((item) => item.id));
  await insertRows(
    client,
    "заказ",
    [
      "код_заказа",
      "код_покупателя",
      "дата_создания",
      "статус",
      "итоговая_сумма",
      "адрес",
      "код_купона",
      "скидка",
      "оплата:jsonb",
      "история:jsonb",
    ],
    orders
      .filter((item) => userIds.has(item.buyerId))
      .map((item) => [
        item.id,
        item.buyerId,
        ts(item.createdAt) || new Date().toISOString(),
        ru(ORDER_RU, item.status),
        item.payment?.amount ?? 0,
        item.address || null,
        item.coupon && promoCodes.has(item.coupon) ? item.coupon : null,
        item.discount || 0,
        JSON.stringify(item.payment || {}),
        JSON.stringify(item.history || []),
      ])
  );

  const suborders = [];
  const lines = [];
  orders.forEach((order) => {
    if (!userIds.has(order.buyerId)) return;
    (order.suborders || []).forEach((sub) => {
      if (!sellerIds.has(sub.sellerId)) return;
      const subId = `${order.id}:${sub.sellerId}`;
      const sum = (sub.items || []).reduce((total, item) => total + item.price * item.qty, 0);
      suborders.push([subId, order.id, sub.sellerId, ru(ORDER_RU, sub.status), sum]);
      (sub.items || []).forEach((item) => {
        if (!productIds.has(item.productId)) return;
        lines.push([
          `${subId}:${item.productId}`,
          subId,
          item.productId,
          item.name,
          item.qty,
          item.price,
          item.price * item.qty,
          item.commissionRate,
          Boolean(item.fragile),
          item.category || null,
        ]);
      });
    });
  });
  await insertRows(
    client,
    "заказ_продавца",
    ["код_подзаказа", "код_заказа", "код_продавца", "статус", "сумма"],
    suborders
  );
  await insertRows(
    client,
    "позиция_заказа",
    [
      "код_позиции",
      "код_подзаказа",
      "код_товара",
      "название",
      "количество",
      "цена_на_момент_покупки",
      "сумма",
      "ставка_комиссии",
      "хрупкий",
      "категория",
    ],
    lines
  );

  const lineIds = new Set(lines.map((row) => row[0]));
  const cartRows = [];
  Object.entries(state.carts || {}).forEach(([userId, cart]) => {
    if (!userIds.has(userId)) return;
    (cart || []).forEach((line, index) => {
      if (!productIds.has(line.productId)) return;
      cartRows.push([`${userId}:${line.productId}`, userId, line.productId, index + 1, line.qty]);
    });
  });
  await insertRows(
    client,
    "корзина",
    ["код_корзины", "код_пользователя", "код_товара", "позиция_корзины", "количество"],
    cartRows
  );

  await insertRows(
    client,
    "возврат_спор",
    [
      "код_возврата",
      "код_позиции_заказа",
      "код_заказа",
      "код_покупателя",
      "код_продавца",
      "код_товара",
      "название",
      "количество",
      "цена",
      "ставка_комиссии",
      "код_пользователя_решающего_спор",
      "причина",
      "комментарий",
      "статус",
      "решение",
      "сумма_компенсации",
      "списание_продавца",
      "возврат_комиссии",
      "создан",
      "решён",
    ],
    (state.returns || [])
      .filter((item) => userIds.has(item.buyerId) && orderIds.has(item.orderId))
      .map((item) => {
        const lineId = `${item.orderId}:${item.sellerId}:${item.productId}`;
        return [
          item.id,
          lineIds.has(lineId) ? lineId : null,
          item.orderId,
          item.buyerId,
          sellerIds.has(item.sellerId) ? item.sellerId : null,
          productIds.has(item.productId) ? item.productId : null,
          item.name || null,
          item.qty || null,
          item.price || null,
          item.commissionRate ?? null,
          item.resolverId && userIds.has(item.resolverId) ? item.resolverId : null,
          item.reason || "—",
          item.comment || null,
          ru(RETURN_RU, item.status),
          item.decision || null,
          item.compensation ?? null,
          item.sellerDebit ?? null,
          item.commissionBack ?? null,
          ts(item.at),
          ts(item.resolvedAt),
        ];
      })
  );

  await insertRows(
    client,
    "выплата_продавцу",
    [
      "код_выплаты",
      "код_продавца",
      "код_подзаказа",
      "период",
      "оплачено",
      "сумма_комиссии",
      "удержания",
      "корректировки",
      "к_выплате",
      "перенос",
      "статус",
      "заметки:jsonb",
    ],
    (state.payouts || [])
      .filter((item) => sellerIds.has(item.sellerId))
      .map((item) => [
        item.id,
        item.sellerId,
        null,
        item.period,
        item.gross || 0,
        item.commission || 0,
        item.holds || 0,
        item.adjustments || 0,
        item.net || 0,
        item.carryOut || 0,
        item.status === "paid" ? "выплачена" : item.status === "open" ? "открыта" : item.status,
        JSON.stringify(item.notes || []),
      ])
  );

  const backups = state.backups || [];
  await insertRows(
    client,
    "резервная_копия",
    ["код", "тип", "создана", "размер", "статус", "ошибка", "контрольная_сумма", "примечание", "по_расписанию"],
    backups.map((item) => [
      item.id,
      item.type === "full" ? "полный" : item.type === "differential" ? "дифференциальный" : item.type === "journal" ? "журнальный" : item.type,
      ts(item.createdAt) || new Date().toISOString(),
      item.size || 0,
      item.status === "success" ? "успешна" : item.status === "failed" ? "ошибка" : item.status === "expired" ? "истекла" : item.status,
      item.error || null,
      item.checksum || null,
      item.note || null,
      Boolean(item.scheduled),
    ])
  );

  const backupIds = new Set(backups.map((item) => item.id));
  await insertRows(
    client,
    "архив_копии",
    ["код", "данные:jsonb"],
    Object.entries(state.archives || {})
      .filter(([id]) => backupIds.has(id))
      .map(([id, data]) => [id, JSON.stringify(data)])
  );

  await insertRows(
    client,
    "аудит",
    ["код", "когда", "код_пользователя", "кто", "действие", "объект", "до", "после", "ip", "ua"],
    (state.audit || []).map((item) => [
      item.id,
      ts(item.at) || new Date().toISOString(),
      item.actorId && userIds.has(item.actorId) ? item.actorId : null,
      item.actor || null,
      item.action || "—",
      item.entity || null,
      item.before == null ? null : String(item.before),
      item.after == null ? null : String(item.after),
      item.ip || null,
      item.ua || null,
    ])
  );

  await insertRows(
    client,
    "журнал",
    ["код", "уровень", "когда", "сообщение"],
    (state.logs || []).map((item) => [
      item.id,
      item.level,
      ts(item.at) || new Date().toISOString(),
      item.message,
    ])
  );

  await insertRows(
    client,
    "уведомление",
    ["код", "код_пользователя", "текст", "когда", "прочитано"],
    (state.notifications || [])
      .filter((item) => userIds.has(item.userId))
      .map((item) => [
        item.id,
        item.userId,
        item.text,
        ts(item.at) || new Date().toISOString(),
        Boolean(item.read),
      ])
  );

  const observations = [];
  Object.entries(state.observations || {}).forEach(([userId, notes]) => {
    if (!userIds.has(userId)) return;
    (notes || []).forEach((note) => {
      observations.push([note.id, userId, note.date || null, note.text]);
    });
  });
  await insertRows(client, "наблюдение", ["код", "код_пользователя", "дата", "текст"], observations);

  await insertRows(
    client,
    "подписка",
    ["код_пользователя", "новости", "события"],
    Object.entries(state.subscriptions || {})
      .filter(([userId]) => userIds.has(userId))
      .map(([userId, sub]) => [userId, Boolean(sub.news), Boolean(sub.events)])
  );

  await insertRows(
    client,
    "настройка",
    ["id", "nasa:jsonb", "параметры:jsonb", "seq"],
    [[1, JSON.stringify(state.nasa || {}), JSON.stringify(state.settings || {}), state.seq || 1]]
  );
}

const MIRROR_TABLES = [
  "архив_копии",
  "резервная_копия",
  "возврат_спор",
  "выплата_продавцу",
  "корзина",
  "позиция_заказа",
  "заказ_продавца",
  "заказ",
  "модерация_товара",
  "атрибуты_мерча",
  "атрибуты_оптики",
  "изображение_товара",
  "товар",
  "модерация_статьи",
  "комментарий",
  "статья_медиа",
  "статья",
  "купон",
  "медиа_контент_nasa",
  "астрономическое_событие",
  "уведомление",
  "наблюдение",
  "подписка",
  "аудит",
  "журнал",
  "пользователь",
  "продавец",
  "настройка",
];

async function freshSeed() {
  const { createSeed } = await import("../../client/src/domain/engine.js");
  return createSeed();
}

async function writeState(client, state) {
  await client.query(`TRUNCATE TABLE ${MIRROR_TABLES.map((name) => `"${name}"`).join(", ")}`);
  await mirror(client, state);
  await client.query(
    `INSERT INTO "снимок" ("id", "данные") VALUES (1, $1::jsonb)
     ON CONFLICT ("id") DO UPDATE SET "данные" = EXCLUDED."данные", "обновлён" = now()`,
    [JSON.stringify(state)]
  );
}

async function saveState(state) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await writeState(client, state);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function loadState() {
  const { rows } = await pool.query(`SELECT "данные" FROM "снимок" WHERE "id" = 1`);
  if (!rows.length) {
    const seed = await freshSeed();
    await saveState(seed);
    return seed;
  }
  return rows[0].данные;
}

const DROP_LEGACY = `
DROP TABLE IF EXISTS
    "статья_медиа", "модерация_статьи", "модерация_товара", "комментарий",
    "возврат_спор", "корзина", "позиция_заказа", "выплата_продавцу",
    "заказ_продавца", "заказ", "изображение_товара", "атрибуты_мерча",
    "атрибуты_оптики", "товар", "купон", "статья", "медиа_контент_nasa",
    "астрономическое_событие", "пользователь", "продавец", "архив_копии",
    "резервная_копия", "аудит", "журнал", "уведомление", "наблюдение",
    "подписка", "настройка", "снимок"
CASCADE`;

async function schemaReady() {
  const { rows } = await pool.query(`
    SELECT data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'пользователь'
      AND column_name = 'код_пользователя'
  `);
  if (!rows.length || rows[0].data_type !== "text") return false;
  const snap = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'снимок'
  `);
  return snap.rows.length > 0;
}

async function initDb() {
  if (!(await schemaReady())) {
    await pool.query(DROP_LEGACY);
  }
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(sql);
  return loadState();
}

async function resetState() {
  const seed = await freshSeed();
  await saveState(seed);
  return seed;
}

module.exports = { initDb, loadState, saveState, writeState, resetState };
