import { payoutNet, ROLES } from "./labels.js";
import { checksum, createSeed, snapshotOf } from "./seed.js";

export function apply(state, action) {
  const next = structuredClone(state);
  try {
    const result = handlers[action.type]?.(next, action);
    if (!result) {
      return {
        state,
        result: { ok: false, message: "Неизвестная операция" },
      };
    }
    if (result.unchanged || result.rollback) return { state, result };
    return { state: next, result };
  } catch (error) {
    return {
      state,
      result: { ok: false, message: error.message || "Ошибка операции" },
    };
  }
}

const handlers = {
  ADD_CART: addCart,
  SET_QTY: setQty,
  CLEAR_CART: clearCart,
  CHECKOUT: checkout,
  FULFILL: fulfill,
  CANCEL_ORDER: cancelOrder,
  CREATE_RETURN: createReturn,
  DECIDE_RETURN: decideReturn,
  SAVE_PRODUCT: saveProduct,
  SUBMIT_PRODUCT: submitProduct,
  IMPORT_CSV: importCsv,
  SAVE_ARTICLE: saveArticle,
  DELETE_ARTICLE: deleteArticle,
  MODERATE: moderate,
  POST_COMMENT: postComment,
  MODERATE_COMMENT: moderateComment,
  SAVE_EVENT: saveEvent,
  SAVE_PROMO: savePromo,
  NASA_TOGGLE: nasaToggle,
  NASA_SYNC: nasaSync,
  CREATE_USER: createUser,
  REGISTER: registerUser,
  SET_ROLE: setRole,
  SET_BLOCK: setBlock,
  NOTE_LOGIN: noteLogin,
  FAIL_LOGIN: failLogin,
  SET_SECURITY: setSecurity,
  RECORD_METRICS: recordMetrics,
  BACKUP: backup,
  SET_AUTO_BACKUP: setAutoBackup,
  RUN_DUE_BACKUP: runDueBackup,
  SET_DATA_ARCHIVE: setDataArchive,
  ARCHIVE_RECORDS: archiveRecords,
  RUN_DUE_ARCHIVE: runDueArchive,
  RESTORE_RECORD_ARCHIVE: restoreRecordArchive,
  RESTORE: restore,
  SET_POLICY: setPolicy,
  MATCH_STATEMENT: matchStatement,
  RECALC_PAYOUT: recalcPayout,
  SUBSCRIBE: subscribe,
  TOGGLE_FAVORITE: toggleFavorite,
  ADD_OBSERVATION: addObservation,
  MARK_READ: markRead,
  PROBE_FOREIGN: probeForeign,
};

function now() {
  return new Date().toISOString();
}

function userById(state, id) {
  return state.users.find((user) => user.id === id) || null;
}

function requireUser(state, id) {
  const user = userById(state, id);
  if (!user) throw new Error("Нужна авторизация");
  if (user.blocked) {
    const reason = String(user.blockReason || "").trim();
    throw new Error(reason ? `Учётная запись заблокирована. Причина: ${reason}` : "Учётная запись заблокирована");
  }
  return user;
}

function sellerOf(state, user) {
  return state.sellers.find((seller) => seller.id === user.sellerId) || null;
}

function productById(state, id) {
  return state.products.find((product) => product.id === id) || null;
}

function available(product) {
  return product.stock - product.reserved;
}

function log(state, level, message) {
  state.logs.unshift({
    id: `L-${state.seq++}`,
    level,
    at: now(),
    message,
  });
}

function audit(state, actor, entry) {
  state.audit.unshift({
    id: `AUD-${state.seq++}`,
    at: now(),
    actorId: actor?.id || null,
    actor: actor?.name || "система",
    ip: "127.0.0.1",
    ua: "AstroHub/demo",
    level: "AUDIT",
    ...entry,
  });
}

function deny(state, actor, action, entity) {
  audit(state, actor, {
    action,
    entity,
    before: "—",
    after: "403 Forbidden",
  });
  log(state, "AUDIT", `${action}: отказано (${entity})`);
  return {
    ok: false,
    code: 403,
    message: "403 Forbidden. Действие записано в аудит.",
  };
}

function notifyDba(state, text) {
  state.users
    .filter((user) => user.role === "dba")
    .forEach((user) => {
      state.notifications.unshift({
        id: `N-${state.seq++}`,
        userId: user.id,
        text,
        at: now(),
        read: false,
      });
    });
}

function validateProductFields(product, products, selfId) {
  if (!product.name?.trim()) throw new Error("Укажите название");
  if (!product.sku?.trim()) throw new Error("Укажите SKU");
  const sku = product.sku.trim();
  if (products.some((item) => item.sku === sku && item.id !== selfId)) {
    throw new Error(`SKU ${sku} уже занят`);
  }
  if (!(product.price > 0)) throw new Error("Цена должна быть больше нуля");
  if (product.stock < 0 || Number.isNaN(Number(product.stock))) {
    throw new Error("Остаток не может быть отрицательным");
  }
  if (!["optics", "merch", "accessories"].includes(product.category)) {
    throw new Error("Неизвестная категория");
  }
  if (product.category !== "merch") {
    const focal = Number(product.attrs?.focal);
    const aperture = Number(product.attrs?.aperture);
    if (!(focal > 0)) throw new Error("Фокусное расстояние должно быть больше 0");
    if (!(aperture > 0)) throw new Error("Апертура должна быть больше 0");
    if (!product.attrs?.scheme) throw new Error("Укажите оптическую схему");
  } else {
    if (!product.attrs?.size) throw new Error("Укажите размер мерча");
    if (!product.attrs?.material) throw new Error("Укажите материал");
  }
}

function addCart(state, { actorId, productId }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "buyer") {
    return deny(state, actor, "Добавление в корзину", `product:${productId}`);
  }
  const product = productById(state, productId);
  if (!product || product.status !== "published") {
    throw new Error("Товар недоступен");
  }
  const cart = state.carts[actorId] || [];
  const line = cart.find((item) => item.productId === productId);
  const nextQty = (line?.qty || 0) + 1;
  if (nextQty > available(product)) throw new Error("Недостаточно остатка");
  if (line) line.qty = nextQty;
  else cart.push({ productId, qty: 1 });
  state.carts[actorId] = cart;
  return { ok: true, message: `${product.name} в корзине` };
}

function clearCart(state, { actorId }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "buyer") return deny(state, actor, "Очистка корзины", actor.id);
  state.carts[actorId] = [];
  return { ok: true, message: "Корзина очищена" };
}

function setQty(state, { actorId, productId, qty }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "buyer") return deny(state, actor, "Изменение корзины", productId);
  const cart = state.carts[actorId] || [];
  if (qty <= 0) {
    state.carts[actorId] = cart.filter((item) => item.productId !== productId);
    return { ok: true, message: "Позиция убрана" };
  }
  const product = productById(state, productId);
  if (!product || qty > available(product)) throw new Error("Недостаточно остатка");
  const line = cart.find((item) => item.productId === productId);
  if (line) line.qty = qty;
  return { ok: true, message: "Количество обновлено" };
}

function validatePromo(state, code, subtotal, actorId) {
  const promo = state.promos.find(
    (item) => item.code.toLowerCase() === String(code).trim().toLowerCase()
  );
  if (!promo || !promo.active) throw new Error("Купон не найден");
  if (promo.expires && promo.expires < new Date().toISOString().slice(0, 10)) {
    throw new Error("Срок купона истёк");
  }
  if (subtotal < promo.minCart) {
    throw new Error(`Минимальная корзина для купона: ${promo.minCart} ₽`);
  }
  if (promo.used >= promo.limit) throw new Error("Лимит купона исчерпан");
  if (promo.users.includes(actorId)) throw new Error("Купон уже использован этим аккаунтом");
  return promo;
}

function checkout(state, { actorId, couponCode, address, clientPriceHack }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "buyer") {
    return deny(state, actor, "Оформление заказа", "checkout");
  }
  const cart = state.carts[actorId] || [];
  if (!cart.length) throw new Error("Корзина пуста");
  if (!address?.trim()) throw new Error("Укажите адрес получения");

  if (clientPriceHack) {
    audit(state, actor, {
      action: "Попытка подмены цены в корзине",
      entity: "cart",
      before: "каталожная цена",
      after: "отклонено",
    });
    log(state, "AUDIT", "Покупатель передал цену с клиента. Сервер отклонил оплату.");
    return {
      ok: false,
      message:
        "Цена пересчитана на сервере и не совпала с переданной. Оплата отклонена, корзина не изменена.",
    };
  }

  const prepared = [];
  let subtotal = 0;
  for (const line of cart) {
    const product = productById(state, line.productId);
    if (!product || product.status !== "published") {
      throw new Error("Часть товаров недоступна. Заказ не создан.");
    }
    if (line.qty > available(product)) {
      throw new Error(`Недостаточно остатка: ${product.name}. Заказ не создан.`);
    }
    const seller = state.sellers.find((item) => item.id === product.sellerId);
    if (!seller || seller.status !== "active") {
      throw new Error(`Продавец недоступен: ${product.name}`);
    }
    subtotal += product.price * line.qty;
    prepared.push({ product, seller, qty: line.qty });
  }

  let promo = null;
  let discount = 0;
  if (couponCode?.trim()) {
    promo = validatePromo(state, couponCode, subtotal, actorId);
    discount = Math.round((subtotal * promo.percent) / 100);
  }
  const total = subtotal - discount;
  if (!(total > 0)) throw new Error("Сумма заказа некорректна");

  const groups = new Map();
  for (const line of prepared) {
    line.product.reserved += line.qty;
    const bucket = groups.get(line.seller.id) || {
      sellerId: line.seller.id,
      status: "paid",
      items: [],
    };
    bucket.items.push({
      productId: line.product.id,
      name: line.product.name,
      qty: line.qty,
      price: line.product.price,
      commissionRate: line.seller.commissionRate,
      fragile: line.product.fragile,
      category: line.product.category,
    });
    groups.set(line.seller.id, bucket);
  }

  const order = {
    id: `AH-${state.seq++}`,
    buyerId: actor.id,
    status: "paid",
    createdAt: now(),
    address: address.trim(),
    coupon: promo?.code || null,
    discount,
    payment: {
      id: `PI-${state.seq++}`,
      status: "captured",
      amount: total,
      method: "учебная",
    },
    history: ["created", "paid"],
    suborders: [...groups.values()],
  };
  state.orders.unshift(order);
  state.carts[actorId] = [];

  for (const sub of order.suborders) {
    const gross = sub.items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const commission = sub.items.reduce(
      (sum, item) => sum + Math.round(item.price * item.qty * item.commissionRate),
      0
    );
    bookGross(state, sub.sellerId, gross, commission, `Заказ ${order.id}`);
  }

  if (promo) {
    promo.used += 1;
    promo.users.push(actor.id);
  }

  const readIds = new Set(
    state.articles
      .filter((article) => article.readerIds?.includes(actor.id))
      .flatMap((article) => article.productIds)
  );
  for (const sub of order.suborders) {
    for (const item of sub.items) {
      if (!readIds.has(item.productId)) continue;
      state.articles.forEach((article) => {
        if (article.productIds.includes(item.productId) && article.readerIds?.includes(actor.id)) {
          article.purchases = (article.purchases || 0) + item.qty;
        }
      });
    }
  }

  audit(state, actor, {
    action: "Оплата заказа",
    entity: `order:${order.id}`,
    before: "корзина",
    after: `${order.suborders.length} субзаказа, ${total} ₽`,
  });
  log(state, "INFO", `Заказ ${order.id} оплачен и разбит по продавцам.`);
  return {
    ok: true,
    message: `Заказ ${order.id} оплачен`,
    orderId: order.id,
    fragile: order.suborders.some((sub) => sub.items.some((item) => item.fragile)),
  };
}

function bookGross(state, sellerId, gross, commission, note) {
  const open = ensureOpenPayout(state, sellerId);
  open.gross += gross;
  open.commission += commission;
  open.notes.push(note);
  syncPayout(open);
  syncCarry(state, sellerId);
}

function ensureOpenPayout(state, sellerId) {
  let open = state.payouts.find(
    (item) => item.sellerId === sellerId && item.status === "open"
  );
  if (open) return open;
  open = {
    id: `PAY-${state.seq++}`,
    sellerId,
    period: new Date().toISOString().slice(0, 7),
    status: "open",
    gross: 0,
    commission: 0,
    holds: 0,
    adjustments: 0,
    notes: [],
    net: 0,
    carryOut: 0,
    raw: 0,
  };
  state.payouts.unshift(open);
  return open;
}

function syncPayout(payout) {
  const money = payoutNet(payout);
  payout.raw = money.raw;
  payout.net = money.net;
  payout.carryOut = money.carryOut;
}

function syncCarry(state, sellerId) {
  const open = state.payouts.find(
    (item) => item.sellerId === sellerId && item.status === "open"
  );
  if (!open) return;
  const period = nextPeriod(open.period);
  let next = state.payouts.find(
    (item) => item.sellerId === sellerId && item.period === period && item.status === "next"
  );
  if (open.carryOut > 0) {
    if (!next) {
      next = {
        id: `PAY-${state.seq++}`,
        sellerId,
        period,
        status: "next",
        gross: 0,
        commission: 0,
        holds: open.carryOut,
        adjustments: 0,
        notes: ["Удержание перенесено из периода " + open.period],
        net: 0,
        carryOut: 0,
        raw: -open.carryOut,
      };
      state.payouts.unshift(next);
    } else {
      next.holds = open.carryOut;
      next.raw = -open.carryOut;
      next.net = 0;
    }
  } else if (next && next.gross === 0) {
    next.holds = 0;
    next.raw = 0;
    next.net = 0;
  }
}

function nextPeriod(period) {
  const [year, month] = period.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, 1));
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
}

function fulfill(state, { actorId, orderId }) {
  const actor = requireUser(state, actorId);
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) throw new Error("Заказ не найден");
  if (order.status !== "paid") throw new Error("В «Выполнен» переводится только оплаченный заказ");

  const ownSubs =
    actor.role === "dba"
      ? order.suborders
      : order.suborders.filter((sub) => sub.sellerId === actor.sellerId);
  if (actor.role !== "seller" && actor.role !== "dba") {
    return deny(state, actor, "Смена статуса заказа", order.id);
  }
  if (!ownSubs.length) return deny(state, actor, "Чужой заказ", order.id);

  for (const sub of ownSubs) {
    if (sub.status === "fulfilled") continue;
    for (const item of sub.items) {
      const product = productById(state, item.productId);
      if (!product) continue;
      if (product.reserved < item.qty) throw new Error("Резерв не сходится, отгрузка остановлена");
      product.reserved -= item.qty;
      product.stock -= item.qty;
      if (product.stock < 0) throw new Error("Остаток ушёл бы в минус");
    }
    sub.status = "fulfilled";
  }
  if (order.suborders.every((sub) => sub.status === "fulfilled")) {
    order.status = "fulfilled";
    order.history.push("fulfilled");
    order.payment.status = "captured";
  }
  audit(state, actor, {
    action: "Статус заказа",
    entity: `order:${order.id}`,
    before: "paid",
    after: order.status,
  });
  return { ok: true, message: `Заказ ${order.id}: ${order.status === "fulfilled" ? "выполнен" : "субзаказ отгружен"}` };
}

function cancelOrder(state, { actorId, orderId }) {
  const actor = requireUser(state, actorId);
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) throw new Error("Заказ не найден");
  const allowed =
    actor.role === "dba" || (actor.role === "buyer" && order.buyerId === actor.id);
  if (!allowed) return deny(state, actor, "Отмена чужого заказа", order.id);
  if (order.status !== "paid") throw new Error("Отменить можно только оплаченный заказ");
  for (const sub of order.suborders) {
    for (const item of sub.items) {
      const product = productById(state, item.productId);
      if (product) product.reserved = Math.max(0, product.reserved - item.qty);
    }
    sub.status = "cancelled";
  }
  order.status = "cancelled";
  order.history.push("cancelled");
  order.payment.status = "void";
  audit(state, actor, {
    action: "Отмена заказа",
    entity: `order:${order.id}`,
    before: "paid",
    after: "cancelled",
  });
  return { ok: true, message: `Заказ ${order.id} отменён, резерв снят` };
}

function createReturn(state, { actorId, orderId, productId, reason, comment }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "buyer") return deny(state, actor, "Заявка на возврат", orderId);
  const order = state.orders.find((item) => item.id === orderId && item.buyerId === actor.id);
  if (!order) throw new Error("Заказ не найден");
  if (!["paid", "fulfilled"].includes(order.status)) {
    throw new Error("Возврат доступен для оплаченного или выполненного заказа");
  }
  if (!reason?.trim()) throw new Error("Укажите причину");
  let found = null;
  let sellerId = null;
  for (const sub of order.suborders) {
    const item = sub.items.find((line) => line.productId === productId);
    if (item) {
      found = item;
      sellerId = sub.sellerId;
    }
  }
  if (!found) throw new Error("Позиция не входит в заказ");
  if (
    state.returns.some(
      (item) =>
        item.orderId === order.id &&
        item.productId === productId &&
        !["rejected"].includes(item.status)
    )
  ) {
    throw new Error("По этой позиции заявка уже есть");
  }
  const ticket = {
    id: `RMA-${state.seq++}`,
    orderId: order.id,
    buyerId: actor.id,
    sellerId,
    productId,
    name: found.name,
    qty: found.qty,
    price: found.price,
    commissionRate: found.commissionRate,
    reason: reason.trim(),
    comment: comment?.trim() || "",
    status: "requested",
    decision: null,
    compensation: 0,
    at: now(),
  };
  state.returns.unshift(ticket);
  audit(state, actor, {
    action: "Заявка на возврат",
    entity: ticket.id,
    before: "—",
    after: ticket.reason,
  });
  return { ok: true, message: `Заявка ${ticket.id} создана` };
}

function decideReturn(state, { actorId, returnId, decision, note, partialAmount, extraHold }) {
  const actor = requireUser(state, actorId);
  const ticket = state.returns.find((item) => item.id === returnId);
  if (!ticket) throw new Error("Заявка не найдена");
  if (!["requested", "review"].includes(ticket.status)) {
    throw new Error("Решение по этой заявке уже вынесено");
  }
  const owns = actor.role === "seller" && actor.sellerId === ticket.sellerId;
  if (actor.role !== "dba" && !owns) {
    return deny(state, actor, "Решение по чужому возврату", ticket.id);
  }
  if (!["refund", "partial", "reject"].includes(decision)) {
    throw new Error("Неизвестное решение");
  }

  if (decision === "reject") {
    ticket.status = "rejected";
    ticket.decision = note?.trim() || "Отказ";
    ticket.compensation = 0;
    audit(state, actor, {
      action: "Отказ в возврате",
      entity: ticket.id,
      before: "review",
      after: "rejected",
    });
    return { ok: true, message: `${ticket.id}: отказ` };
  }

  const full = ticket.price * ticket.qty;
  const compensation =
    decision === "partial" ? Math.round(Number(partialAmount)) : full;
  if (!(compensation > 0) || compensation > full) {
    throw new Error("Сумма компенсации должна быть в пределах стоимости позиции");
  }
  const sellerDebit = Math.round(compensation * (1 - ticket.commissionRate));
  const commissionBack = compensation - sellerDebit;
  const shipping = extraHold ? 700 : 0;
  const open = ensureOpenPayout(state, ticket.sellerId);
  open.adjustments -= sellerDebit + shipping;
  open.notes.push(
    `${ticket.id}: компенсация ${compensation} ₽, комиссия −${commissionBack} ₽${
      shipping ? `, доставка ${shipping} ₽` : ""
    }`
  );
  syncPayout(open);
  syncCarry(state, ticket.sellerId);

  const order = state.orders.find((item) => item.id === ticket.orderId);
  if (order && decision === "refund" && compensation === full) {
    const allRefunded = order.suborders.every((sub) =>
      sub.items.every((item) => {
        if (item.productId === ticket.productId) return true;
        return state.returns.some(
          (row) =>
            row.orderId === order.id &&
            row.productId === item.productId &&
            row.status === "refunded"
        );
      })
    );
    if (allRefunded && order.suborders.length === 1 && order.suborders[0].items.length === 1) {
      order.status = "returned";
      order.history.push("returned");
    }
  }

  ticket.status = "refunded";
  ticket.decision = decision === "partial" ? "Частичная компенсация" : "Возврат денег";
  ticket.compensation = compensation;
  ticket.sellerDebit = sellerDebit + shipping;
  ticket.commissionBack = commissionBack;
  ticket.resolvedAt = now();
  if (note?.trim()) ticket.comment = `${ticket.comment}\nРешение: ${note.trim()}`.trim();

  audit(state, actor, {
    action: "Решение по возврату",
    entity: ticket.id,
    before: "review",
    after: `${ticket.decision}, ${compensation} ₽`,
  });
  log(state, "INFO", `${ticket.id} закрыт. Выплата продавца пересчитана целиком.`);
  return {
    ok: true,
    message:
      open.carryOut > 0
        ? `${ticket.id}: деньги возвращены. Минусовая выплата запрещена, ${open.carryOut} ₽ удержаны в следующем периоде.`
        : `${ticket.id}: деньги возвращены, выплата скорректирована.`,
    act: ticket.id,
  };
}

function saveProduct(state, { actorId, product }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "seller") return deny(state, actor, "Правка каталога", "product");
  const payload = {
    ...product,
    price: Number(product.price),
    stock: Number(product.stock),
    fragile: Boolean(product.fragile),
    attrs: { ...(product.attrs || {}) },
  };
  validateProductFields(payload, state.products, payload.id);
  if (payload.id) {
    const current = productById(state, payload.id);
    if (!current || current.sellerId !== actor.sellerId) {
      return deny(state, actor, "Чужая карточка", payload.id || "product");
    }
    current.versions.push({
      version: current.version,
      name: current.name,
      price: current.price,
      at: now(),
    });
    current.version += 1;
    current.name = payload.name.trim();
    current.sku = payload.sku.trim();
    current.category = payload.category;
    current.price = payload.price;
    current.stock = payload.stock;
    current.fragile = payload.fragile;
    current.comment = payload.comment || "";
    current.description = payload.description || "";
    current.attrs = payload.attrs;
    if (current.status === "published") current.status = "draft";
    audit(state, actor, {
      action: "Версия карточки",
      entity: current.id,
      before: `v${current.version - 1}`,
      after: `v${current.version}`,
    });
    return { ok: true, message: "Карточка сохранена как черновик новой версии" };
  }
  const created = {
    id: `P-${state.seq++}`,
    sku: payload.sku.trim(),
    sellerId: actor.sellerId,
    name: payload.name.trim(),
    category: payload.category,
    price: payload.price,
    stock: payload.stock,
    reserved: 0,
    status: "draft",
    fragile: payload.fragile,
    comment: payload.comment || "",
    description: payload.description || "",
    attrs: payload.attrs,
    version: 1,
    versions: [],
    rejectReason: "",
  };
  state.products.unshift(created);
  audit(state, actor, {
    action: "Новая карточка",
    entity: created.id,
    before: "—",
    after: created.sku,
  });
  return { ok: true, message: "Черновик создан", productId: created.id };
}

function submitProduct(state, { actorId, productId }) {
  const actor = requireUser(state, actorId);
  const product = productById(state, productId);
  if (!product) throw new Error("Карточка не найдена");
  if (actor.role !== "seller" || product.sellerId !== actor.sellerId) {
    return deny(state, actor, "Отправка чужой карточки", productId);
  }
  if (!["draft", "unpublished"].includes(product.status)) {
    throw new Error("На модерацию уходит черновик или снятая карточка");
  }
  validateProductFields(product, state.products, product.id);
  product.status = "moderation";
  product.rejectReason = "";
  return { ok: true, message: `${product.name} отправлен на модерацию` };
}

function importCsv(state, { actorId, text }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "seller") return deny(state, actor, "Импорт каталога", "csv");
  const rows = parseCatalogCsv(text);
  if (!rows.length) throw new Error("В файле нет строк");
  const errors = [];
  const prepared = [];
  rows.forEach((row, index) => {
    try {
      const product = csvRowToProduct(row);
      validateProductFields(product, [...state.products, ...prepared], null);
      if (prepared.some((item) => item.sku === product.sku)) {
        throw new Error("SKU повторяется внутри файла");
      }
      prepared.push(product);
    } catch (error) {
      errors.push({ line: index + 2, message: error.message, sku: row.sku || "" });
    }
  });
  if (errors.length) {
    log(state, "WARN", `Импорт каталога отклонён: ${errors.length} строк с ошибками.`);
    return {
      ok: false,
      message: "Импорт отменён целиком: есть ошибки. Ни одна строка не записана.",
      errors,
    };
  }
  prepared.forEach((product) => {
    state.products.unshift({
      ...product,
      id: `P-${state.seq++}`,
      sellerId: actor.sellerId,
      reserved: 0,
      status: "draft",
      version: 1,
      versions: [],
      rejectReason: "",
    });
  });
  audit(state, actor, {
    action: "Импорт CSV",
    entity: "catalog",
    before: "—",
    after: `${prepared.length} черновиков`,
  });
  return { ok: true, message: `Импортировано ${prepared.length} карточек`, errors: [] };
}

function parseCatalogCsv(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].split(",").map((cell) => cell.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const row = {};
    header.forEach((key, index) => {
      row[key] = cells[index] ?? "";
    });
    return row;
  });
}

function csvRowToProduct(row) {
  return {
    sku: row.sku,
    name: row.name,
    category: row.category,
    price: Number(row.price),
    stock: Number(row.stock),
    fragile: ["1", "true", "да", "yes"].includes(String(row.fragile).toLowerCase()),
    comment: row.comment || "",
    description: row.description || row.comment || "",
    attrs: {
      aperture: Number(row.aperture || 0),
      focal: Number(row.focal || 0),
      scheme: row.scheme || "",
      size: row.size || "",
      material: row.material || "",
    },
  };
}

export function previewCatalogCsv(text, existing = []) {
  const rows = parseCatalogCsv(text);
  const errors = [];
  const seen = new Set();
  rows.forEach((row, index) => {
    try {
      const product = csvRowToProduct(row);
      if (seen.has(product.sku)) throw new Error("SKU повторяется внутри файла");
      seen.add(product.sku);
      validateProductFields(product, existing, null);
    } catch (error) {
      errors.push({ line: index + 2, message: error.message, sku: row.sku || "" });
    }
  });
  return { rows, errors };
}

export const CSV_SAMPLE = `sku,name,category,price,stock,fragile,comment,aperture,focal,scheme,size,material
BIN-10,Бинокль 10x50,optics,8000,10,true,Корпус обрезинен,50,180,Бинокль,,
MRC-SOCK,Носки «Орион»,merch,700,30,false,Пара,0,0,,43,хлопок`;

function saveArticle(state, { actorId, article, mode }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "editor" && actor.role !== "dba") {
    return deny(state, actor, "Публикация материала", article?.title || "article");
  }
  if (!article.title?.trim() || !article.body?.trim()) {
    throw new Error("Нужны заголовок и текст");
  }
  const publishAt = article.publishAt || null;
  let status = "draft";
  if (mode === "moderation") status = "moderation";
  if (mode === "publish") {
    status = publishAt && new Date(publishAt).getTime() > Date.now() ? "scheduled" : "published";
  }
  if (article.id) {
    const current = state.articles.find((item) => item.id === article.id);
    if (!current) throw new Error("Материал не найден");
    current.versions.push({
      version: current.version,
      title: current.title,
      body: current.body,
      at: now(),
    });
    current.version += 1;
    current.title = article.title.trim();
    current.lead = article.lead || "";
    current.body = article.body.trim();
    current.kind = article.kind || current.kind;
    current.productIds = article.productIds || [];
    current.photoIds = article.photoIds || [];
    current.publishAt = publishAt;
    current.status = status;
    audit(state, actor, {
      action: "Версия материала",
      entity: current.id,
      before: `v${current.version - 1}`,
      after: `${status}`,
    });
    return { ok: true, message: statusText(status) };
  }
  const created = {
    id: `A-${state.seq++}`,
    kind: article.kind || "article",
    title: article.title.trim(),
    lead: article.lead || "",
    body: article.body.trim(),
    status,
    publishAt,
    authorId: actor.id,
    productIds: article.productIds || [],
    photoIds: article.photoIds || [],
    reads: 0,
    readerIds: [],
    purchases: 0,
    version: 1,
    versions: [],
    rejectReason: "",
  };
  state.articles.unshift(created);
  audit(state, actor, {
    action: "Новый материал",
    entity: created.id,
    before: "—",
    after: status,
  });
  return { ok: true, message: statusText(status), articleId: created.id };
}

function statusText(status) {
  if (status === "published") return "Материал опубликован";
  if (status === "scheduled") return "Публикация отложена";
  if (status === "moderation") return "Материал отправлен на модерацию";
  return "Черновик сохранён";
}

function deleteArticle(state, { actorId, articleId }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "editor" && actor.role !== "dba") {
    return deny(state, actor, "Удаление материала", articleId);
  }
  const article = state.articles.find((item) => item.id === articleId);
  if (!article) throw new Error("Материал не найден");
  const photoIds = new Set(article.photoIds || []);
  state.articles = state.articles.filter((item) => item.id !== articleId);
  state.comments = state.comments.filter((item) => item.articleId !== articleId);
  state.photos = state.photos.filter((item) => !photoIds.has(item.id));
  audit(state, actor, {
    action: "Удаление материала",
    entity: articleId,
    before: article.title,
    after: "удалён вместе с фото и комментариями",
  });
  log(state, "WARN", `Удалён материал ${articleId} с вложениями.`);
  return { ok: true, message: "Материал, фото и комментарии удалены" };
}

function moderate(state, { actorId, entity, id, decision, reason }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "moderator" && actor.role !== "dba") {
    return deny(state, actor, "Модерация", `${entity}:${id}`);
  }
  if (entity === "product") {
    const product = productById(state, id);
    if (!product || product.status !== "moderation") throw new Error("Карточка не ждёт модерации");
    if (decision === "approve") {
      product.status = "published";
      product.rejectReason = "";
    } else {
      if (!reason?.trim()) throw new Error("Укажите причину отклонения");
      product.status = "draft";
      product.rejectReason = reason.trim();
    }
  } else if (entity === "article") {
    const article = state.articles.find((item) => item.id === id);
    if (!article || article.status !== "moderation") throw new Error("Материал не ждёт модерации");
    if (decision === "approve") {
      article.status =
        article.publishAt && new Date(article.publishAt).getTime() > Date.now()
          ? "scheduled"
          : "published";
      article.rejectReason = "";
    } else {
      if (!reason?.trim()) throw new Error("Укажите причину отклонения");
      article.status = "draft";
      article.rejectReason = reason.trim();
    }
  } else {
    throw new Error("Неизвестная заявка");
  }
  audit(state, actor, {
    action: decision === "approve" ? "Одобрение" : "Отклонение",
    entity: `${entity}:${id}`,
    before: "moderation",
    after: decision === "approve" ? "approved" : reason,
  });
  return {
    ok: true,
    message: decision === "approve" ? "Заявка одобрена" : "Заявка возвращена автору",
  };
}

function postComment(state, { actorId, articleId, text }) {
  const actor = requireUser(state, actorId);
  if (!["reader", "buyer", "editor"].includes(actor.role)) {
    return deny(state, actor, "Комментарий", articleId);
  }
  if (!text?.trim()) throw new Error("Пустой комментарий");
  state.comments.unshift({
    id: `C-${state.seq++}`,
    articleId,
    authorName: actor.name,
    text: text.trim(),
    status: "pending",
    at: now(),
  });
  return { ok: true, message: "Комментарий отправлен на модерацию" };
}

function moderateComment(state, { actorId, commentId, decision }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "editor" && actor.role !== "moderator") {
    return deny(state, actor, "Модерация комментария", commentId);
  }
  const comment = state.comments.find((item) => item.id === commentId);
  if (!comment) throw new Error("Комментарий не найден");
  comment.status = decision === "hide" ? "hidden" : "visible";
  return { ok: true, message: comment.status === "visible" ? "Комментарий показан" : "Комментарий скрыт" };
}

function saveEvent(state, { actorId, event }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "editor" && actor.role !== "dba") {
    return deny(state, actor, "Календарь", event.title || "event");
  }
  if (!event.title?.trim() || !event.date) throw new Error("Нужны дата и название");
  if (event.id) {
    const current = state.events.find((item) => item.id === event.id);
    if (!current) throw new Error("Событие не найдено");
    Object.assign(current, {
      title: event.title.trim(),
      date: event.date,
      description: event.description || "",
      category: event.category || "событие",
    });
    return { ok: true, message: "Событие обновлено" };
  }
  state.events.unshift({
    id: `E-${state.seq++}`,
    title: event.title.trim(),
    date: event.date,
    description: event.description || "",
    category: event.category || "событие",
  });
  return { ok: true, message: "Событие добавлено в календарь" };
}

function savePromo(state, { actorId, promo }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "editor" && actor.role !== "dba") {
    return deny(state, actor, "Промо", promo.code || "promo");
  }
  const code = String(promo.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) throw new Error("Код: 4–16 латинских букв и цифр");
  const percent = Number(promo.percent);
  const minCart = Number(promo.minCart);
  const limit = Number(promo.limit);
  if (!(percent > 0 && percent < 80)) throw new Error("Скидка от 1 до 79%");
  if (minCart < 0) throw new Error("Минимальная корзина не может быть отрицательной");
  if (!(limit > 0)) throw new Error("Нужен лимит использований");
  if (state.promos.some((item) => item.code === code)) throw new Error("Такой купон уже есть");
  state.promos.unshift({
    code,
    percent,
    minCart,
    limit,
    used: 0,
    users: [],
    eventId: promo.eventId || null,
    active: true,
    expires: promo.expires || "2026-12-31",
  });
  audit(state, actor, {
    action: "Новый купон",
    entity: code,
    before: "—",
    after: `${percent}%`,
  });
  return { ok: true, message: `Купон ${code} создан` };
}

function nasaToggle(state, { actorId, online }) {
  const actor = requireUser(state, actorId);
  if (!["editor", "dba"].includes(actor.role)) {
    return deny(state, actor, "Переключение NASA API", "nasa");
  }
  state.nasa.online = Boolean(online);
  if (!state.nasa.online) {
    state.nasa.errorCount += 1;
    log(
      state,
      "WARN",
      "NASA API недоступен. Галерея отдаёт вчерашний снимок из локального кэша."
    );
  } else {
    log(state, "INFO", "Доступ к NASA API восстановлен.");
  }
  return {
    ok: true,
    message: state.nasa.online ? "NASA API включён" : "NASA API отключён, показан кэш",
  };
}

function nasaSync(state, { actorId, photos }) {
  const actor = requireUser(state, actorId);
  if (!["editor", "dba"].includes(actor.role)) {
    return deny(state, actor, "Синхронизация NASA", "nasa");
  }
  if (!state.nasa.online) {
    state.nasa.errorCount += 1;
    log(state, "WARN", "Синхронизация NASA пропущена: API выключен, кэш сохранён.");
    return {
      ok: false,
      message: "API выключен. Фронт продолжает показывать локальный кэш.",
    };
  }
  const incoming = (Array.isArray(photos) ? photos : []).filter((photo) => photo?.image && photo.title);
  if (!incoming.length) throw new Error("NASA не передал снимки");
  const fresh = incoming.slice(0, 12).map((photo) => ({
    id: String(photo.id || `APOD-${photo.date}`),
    title: photo.title,
    description: String(photo.description || "").slice(0, 700),
    source: photo.source || "NASA APOD",
    date: photo.date || new Date().toISOString().slice(0, 10),
    image: photo.image,
    hdurl: photo.hdurl || photo.image,
    tone: "gold",
    articleId: null,
  }));
  const freshIds = new Set(fresh.map((photo) => photo.id));
  const kept = (state.photos || []).filter((photo) => !freshIds.has(photo.id) && !String(photo.id).startsWith("APOD-"));
  state.photos = [...fresh, ...kept];
  state.nasa.lastSync = now();
  log(state, "INFO", `Кэш NASA обновлён: ${fresh.length} снимков APOD.`);
  return { ok: true, message: `В кэш записано снимков: ${fresh.length}` };
}

function createUser(state, { actorId, user }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Создание пользователя", user.email || "user");
  const email = String(user.email || "").trim().toLowerCase();
  if (!email.includes("@")) throw new Error("Нужна почта");
  if (state.users.some((item) => item.email === email)) throw new Error("Почта уже занята");
  if (!ROLES.includes(user.role)) throw new Error("Неизвестная роль");
  if (!user.name?.trim()) throw new Error("Укажите имя");
  let sellerId = user.sellerId || null;
  if (user.role === "seller") {
    if (!sellerId) {
      sellerId = `S-${state.seq++}`;
      state.sellers.push({
        id: sellerId,
        name: user.name.trim(),
        kind: "optics",
        contract: `Д-${state.seq}/26`,
        commissionRate: 0.12,
        status: "active",
      });
    } else if (!state.sellers.some((seller) => seller.id === sellerId)) {
      throw new Error("Продавец с таким ID не найден");
    }
  }
  const created = {
    id: `U-${state.seq++}`,
    name: user.name.trim(),
    email,
    password: demoPassword(state),
    role: user.role,
    blocked: false,
    blockReason: "",
    phone: user.phone || "",
    city: user.city || "",
    sellerId,
    preferences: [],
  };
  state.users.push(created);
  audit(state, actor, {
    action: "Создан пользователь",
    entity: created.id,
    before: "—",
    after: `${created.email} / ${created.role}`,
  });
  return { ok: true, message: `Учётная запись ${email} создана. Пароль: ${created.password}` };
}

function registerUser(state, { user }) {
  const email = String(user?.email || "").trim().toLowerCase();
  const name = String(user?.name || "").trim();
  const password = String(user?.password || "");
  const role = "buyer";
  const min = Number(state.settings?.security?.minPassword) || 5;
  if (!email.includes("@") || email.startsWith("@") || !email.split("@")[1]?.includes(".")) {
    throw new Error("Укажите почту");
  }
  if (state.users.some((item) => item.email === email)) throw new Error("Почта уже занята");
  if (name.length < 2) throw new Error("Укажите имя");
  if (password.length < min) throw new Error(`Пароль не короче ${min} символов`);
  const created = {
    id: `U-${state.seq++}`,
    name,
    email,
    password,
    role,
    blocked: false,
    blockReason: "",
    phone: String(user?.phone || "").trim(),
    city: String(user?.city || "").trim(),
    sellerId: null,
    preferences: [],
    failedAttempts: 0,
    lastSeen: now(),
  };
  state.users.push(created);
  audit(state, created, {
    action: "Регистрация",
    entity: created.id,
    before: "—",
    after: `${created.email} / ${created.role}`,
  });
  return { ok: true, message: `Учётная запись ${email} создана`, userId: created.id, role };
}

function demoPassword(state) {
  const min = Number(state.settings?.security?.minPassword) || 5;
  const base = "astro";
  return base.length >= min ? base : base.padEnd(min, "0");
}

function noteLogin(state, { userId }) {
  const target = userById(state, userId);
  if (!target) return { ok: true, unchanged: true };
  target.lastSeen = now();
  target.failedAttempts = 0;
  return { ok: true };
}

function failLogin(state, { userId }) {
  const target = userById(state, userId);
  if (!target) return { ok: false, message: "Неверная почта или пароль" };
  if (target.blocked) {
    const reason = String(target.blockReason || "").trim() || "Учётная запись заблокирована";
    return { ok: false, message: `Учётная запись заблокирована. Причина: ${reason}` };
  }
  const limit = Number(state.settings?.security?.lockAfterFails) || 5;
  target.failedAttempts = (target.failedAttempts || 0) + 1;
  if (target.failedAttempts >= limit) {
    target.blocked = true;
    target.blockReason = `Превышен лимит неудачных входов (${limit}).`;
    audit(state, target, {
      action: "Блокировка",
      entity: `user:${target.id}`,
      before: "активен",
      after: target.blockReason,
    });
    return { ok: false, message: `${target.name} заблокирован: ${target.blockReason}` };
  }
  return {
    ok: false,
    message: `Неверный пароль. Осталось попыток: ${limit - target.failedAttempts}`,
  };
}

function setSecurity(state, { actorId, security }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Защита данных", "security");
  const minPassword = Number(security?.minPassword);
  const lockAfterFails = Number(security?.lockAfterFails);
  const sessionMinutes = Number(security?.sessionMinutes);
  const bcryptCost = Number(security?.bcryptCost);
  if (!(minPassword >= 4 && minPassword <= 32)) throw new Error("Длина пароля от 4 до 32");
  if (!(lockAfterFails >= 3 && lockAfterFails <= 20)) throw new Error("Блокировка после 3–20 неудачных входов");
  if (!(sessionMinutes >= 5 && sessionMinutes <= 720)) throw new Error("Сессия от 5 до 720 минут");
  if (![10, 12, 14].includes(bcryptCost)) throw new Error("Стоимость bcrypt: 10, 12 или 14");
  state.settings.security = {
    passwordAlgo: "bcrypt",
    bcryptCost,
    backupCipher: "AES-256-GCM",
    tls: "TLS 1.3",
    hideRawPassword: security.hideRawPassword !== false,
    dbTrigger: security.dbTrigger !== false,
    minPassword,
    lockAfterFails,
    sessionMinutes,
    maskPhone: security.maskPhone !== false,
    maskEmail: security.maskEmail !== false,
  };
  audit(state, actor, {
    action: "Защита данных",
    entity: "security",
    before: "—",
    after: `пароль от ${minPassword}, блок после ${lockAfterFails}, сессия ${sessionMinutes} мин`,
  });
  return { ok: true, message: "Правила защиты сохранены" };
}

function recordMetrics(state, { actorId, sample }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Замер БД", "metrics");
  if (!sample) throw new Error("Нет результата замера");
  if (!Array.isArray(state.dbMetrics)) state.dbMetrics = [];
  state.dbMetrics.unshift({ ...sample, id: `M-${state.seq++}` });
  state.dbMetrics = state.dbMetrics.slice(0, 12);
  log(state, "INFO", `Замер БД: SELECT ${sample.selectMs} мс, INSERT ${sample.insertMs} мс, UPDATE ${sample.updateMs} мс, DELETE ${sample.deleteMs} мс.`);
  return { ok: true, message: `Замер записан: чтение ${sample.readMs} мс, запись ${sample.writeMs} мс` };
}

function setRole(state, { actorId, userId, role }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Смена роли", userId);
  if (!ROLES.includes(role)) throw new Error("Неизвестная роль");
  const target = userById(state, userId);
  if (!target) throw new Error("Пользователь не найден");
  if (target.role === "dba" && role !== "dba") {
    const admins = state.users.filter((item) => item.role === "dba" && !item.blocked);
    if (admins.length < 2) throw new Error("Нельзя снять роль с последнего администратора");
  }
  const before = target.role;
  target.role = role;
  audit(state, actor, {
    action: "Смена роли",
    entity: `user:${target.id}`,
    before,
    after: role,
  });
  return { ok: true, message: `${target.name}: ${role}` };
}

function setBlock(state, { actorId, userId, blocked, reason }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Блокировка", userId);
  const target = userById(state, userId);
  if (!target) throw new Error("Пользователь не найден");
  if (target.id === actor.id) throw new Error("Нельзя заблокировать свою учётную запись");
  const before = target.blocked ? target.blockReason || "заблокирован" : "активен";
  if (blocked) {
    const text = String(reason || "").trim();
    if (text.length < 3) throw new Error("Напишите причину блокировки — её увидит пользователь");
    if (target.role === "dba") {
      const admins = state.users.filter((item) => item.role === "dba" && !item.blocked && item.id !== target.id);
      if (!admins.length) throw new Error("Нельзя заблокировать последнего администратора");
    }
    target.blocked = true;
    target.blockReason = text;
  } else {
    target.blocked = false;
    target.blockReason = "";
  }
  audit(state, actor, {
    action: target.blocked ? "Блокировка" : "Разблокировка",
    entity: `user:${target.id}`,
    before,
    after: target.blocked ? target.blockReason : "активен",
  });
  return {
    ok: true,
    message: target.blocked
      ? `${target.name} заблокирован. Причина видна при входе.`
      : `${target.name} разблокирован`,
  };
}

function backup(state, { actorId, backupType, simulateFail, scheduled }) {
  const actor = requireUser(state, actorId);
  const type = backupType;
  if (actor.role !== "dba") return deny(state, actor, "Резервное копирование", type || "backup");
  if (!["full", "differential", "journal"].includes(type)) {
    throw new Error("Выберите тип backup");
  }
  const id = `BK-${state.seq++}`;
  if (simulateFail) {
    state.backups.unshift({
      id,
      type,
      createdAt: now(),
      size: 0,
      status: "failed",
      error: "Защищённое хранилище недоступно",
      checksum: null,
      note: scheduled ? "Автокопия, имитация сбоя" : "Ручной запуск с имитацией сбоя",
      scheduled: Boolean(scheduled),
    });
    log(state, "ERROR", `${id}: резервное копирование не выполнено.`);
    notifyDba(state, `Ошибка backup ${id}. Откройте журнал операций.`);
    audit(state, actor, {
      action: "Backup",
      entity: id,
      before: type,
      after: "failed",
    });
    return { ok: false, message: `${id} завершился ошибкой. Уведомление отправлено администратору.` };
  }
  if (type === "differential" && !state.backups.some((item) => item.type === "full" && item.status === "success")) {
    throw new Error("Дифференциальный backup требует успешный полный");
  }
  const archive = snapshotOf(state);
  const sum = checksum(archive);
  state.archives[id] = archive;
  const lastFull = state.backups.find((item) => item.type === "full" && item.status === "success");
  state.backups.unshift({
    id,
    type,
    createdAt: now(),
    size: JSON.stringify(archive).length,
    status: "success",
    error: null,
    checksum: sum,
    note: scheduled
      ? `Автокопия · ${
          type === "full" ? "полная база" : type === "differential" ? `изменения после ${lastFull?.id || "полного"}` : "журнал транзакций"
        }`
      : type === "full"
        ? "Полная копия базы"
        : type === "differential"
          ? `Изменения после ${lastFull?.id || "полного"}`
          : `Журнал транзакций, записей аудита: ${state.audit.length}`,
    scheduled: Boolean(scheduled),
  });
  applyRetention(state);
  log(state, "INFO", `${id}: ${type} backup создан, контрольная сумма ${sum}.`);
  audit(state, actor, {
    action: "Backup",
    entity: id,
    before: "—",
    after: `${type} / success`,
  });
  return { ok: true, message: scheduled ? `${id} создан по расписанию` : `${id} создан` };
}

const AUTO_DAYS = [1, 3, 5, 7, 14, 30];

function addAutoInterval(fromIso, everyDays, everyMinutes) {
  const date = new Date(fromIso);
  if (everyMinutes > 0) date.setMinutes(date.getMinutes() + everyMinutes);
  else date.setDate(date.getDate() + everyDays);
  return date.toISOString();
}

function autoCaption(policy) {
  if (policy.everyMinutes) return `каждые ${policy.everyMinutes} мин`;
  if (policy.everyDays === 1) return "каждый день";
  return `каждые ${policy.everyDays} дн.`;
}

function setAutoBackup(state, { actorId, enabled, everyDays, everyMinutes, backupType }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Автокопирование", "backup");
  if (!state.settings.autoBackup) state.settings.autoBackup = {};
  if (!enabled) {
    state.settings.autoBackup.enabled = false;
    audit(state, actor, {
      action: "Автокопирование выключено",
      entity: "backup-schedule",
      before: "включено",
      after: "выключено",
    });
    return { ok: true, message: "Автоматическое копирование выключено" };
  }
  const type = backupType || "full";
  if (!["full", "differential", "journal"].includes(type)) throw new Error("Выберите тип backup");
  const minutes = Number(everyMinutes) || 0;
  const days = Number(everyDays) || 0;
  if (minutes !== 2 && !AUTO_DAYS.includes(days)) {
    throw new Error("Интервал: каждый день, 3, 5, 7, 14 или 30 дней");
  }
  const policy = {
    enabled: true,
    everyDays: minutes ? 0 : days,
    everyMinutes: minutes === 2 ? 2 : 0,
    backupType: type,
    lastAt: null,
    nextAt: null,
  };
  state.settings.autoBackup = policy;
  const created = backup(state, { actorId, backupType: type, scheduled: true });
  policy.lastAt = now();
  policy.nextAt = addAutoInterval(policy.lastAt, policy.everyDays, policy.everyMinutes);
  audit(state, actor, {
    action: "Автокопирование включено",
    entity: "backup-schedule",
    before: "выключено",
    after: `${BACKUP_RU[type] || type}, ${autoCaption(policy)}`,
  });
  return {
    ok: created.ok,
    message: `Автокопия ${autoCaption(policy)} включена. Следующая — ${new Date(policy.nextAt).toLocaleString("ru-RU")}. ${created.message}`,
  };
}

const BACKUP_RU = {
  full: "полный",
  differential: "дифференциальный",
  journal: "журнальный",
};

function runDueBackup(state) {
  const policy = state.settings?.autoBackup;
  if (!policy?.enabled || !policy.nextAt || new Date(policy.nextAt).getTime() > Date.now()) {
    return { ok: true, unchanged: true };
  }
  const actor = state.users.find((item) => item.role === "dba" && !item.blocked);
  if (!actor) throw new Error("Автокопия: нет активного администратора");
  const created = backup(state, {
    actorId: actor.id,
    backupType: policy.backupType || "full",
    scheduled: true,
  });
  policy.lastAt = now();
  policy.nextAt = addAutoInterval(policy.lastAt, policy.everyDays, policy.everyMinutes);
  return created;
}

const ARCHIVE_KINDS = ["logs", "audit", "notifications"];
const ARCHIVE_MONTHS = [1, 3, 5, 6, 12];
const ARCHIVE_SPANS = ["1d", ...ARCHIVE_MONTHS.map(String)];
const ARCHIVE_LABEL = {
  logs: "логи",
  audit: "аудит",
  notifications: "уведомления",
};

function splitByAge(list, cutoffMs) {
  const archived = [];
  const live = [];
  (list || []).forEach((item) => {
    const stamp = new Date(item.at || 0).getTime();
    if (Number.isFinite(stamp) && stamp < cutoffMs) archived.push(item);
    else live.push(item);
  });
  return { archived, live };
}

function archiveRecords(state, { actorId, months, kinds, mode }) {
  const automatic = mode === "auto";
  const actor = automatic
    ? state.users.find((item) => item.role === "dba" && !item.blocked)
    : requireUser(state, actorId);
  if (!actor || actor.role !== "dba") {
    if (automatic) return { ok: true, unchanged: true };
    return deny(state, actor, "Архивация", "records");
  }
  const span = String(months);
  if (!ARCHIVE_SPANS.includes(span)) throw new Error("Срок архивации: 1 день, 1, 3, 5, 6 или 12 месяцев");
  const selected = (kinds || ARCHIVE_KINDS).filter((kind) => ARCHIVE_KINDS.includes(kind));
  if (!selected.length) throw new Error("Выберите, что архивировать");
  const cutoff = new Date();
  if (span === "1d") cutoff.setDate(cutoff.getDate() - 1);
  else cutoff.setMonth(cutoff.getMonth() - Number(span));
  const items = {};
  const counts = {};
  let total = 0;
  selected.forEach((kind) => {
    const parts = splitByAge(state[kind], cutoff.getTime());
    items[kind] = parts.archived;
    counts[kind] = parts.archived.length;
    total += parts.archived.length;
    state[kind] = parts.live;
  });
  if (!total) {
    if (automatic) return { ok: true, unchanged: true };
    return { ok: true, message: `Записей старше ${span === "1d" ? "1 дня" : `${span} мес.`} нет — рабочий журнал не изменён` };
  }
  if (!Array.isArray(state.recordArchives)) state.recordArchives = [];
  const id = `AR-${state.seq++}`;
  state.recordArchives.unshift({
    id,
    createdAt: now(),
    mode: automatic ? "auto" : "manual",
    months: span,
    cutoff: cutoff.toISOString(),
    counts,
    items,
    actor: actor.name,
  });
  const summary = selected.map((kind) => `${ARCHIVE_LABEL[kind]}: ${counts[kind]}`).join(", ");
  const ageLabel = span === "1d" ? "1 дня" : `${span} мес.`;
  log(state, "INFO", `${id}: архивация записей старше ${ageLabel} (${summary}).`);
  audit(state, actor, {
    action: automatic ? "Автоархивация" : "Архивация",
    entity: id,
    before: "рабочий журнал",
    after: summary,
  });
  return {
    ok: true,
    message: `${id}: в архив ушло ${total} записей старше ${ageLabel} (${summary})`,
  };
}

function setDataArchive(state, { actorId, enabled, months, kinds }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Политика архивации", "records");
  const span = String(months);
  if (!ARCHIVE_SPANS.includes(span)) throw new Error("Срок архивации: 1 день, 1, 3, 5, 6 или 12 месяцев");
  const selected = (kinds || []).filter((kind) => ARCHIVE_KINDS.includes(kind));
  if (enabled && !selected.length) throw new Error("Выберите, что архивировать");
  const previous = state.settings.dataArchive || {};
  state.settings.dataArchive = {
    enabled: Boolean(enabled),
    months: span,
    kinds: selected.length ? selected : ARCHIVE_KINDS,
    lastAt: previous.lastAt || null,
  };
  audit(state, actor, {
    action: enabled ? "Автоархивация включена" : "Автоархивация выключена",
    entity: "data-archive",
    before: previous.enabled ? "включена" : "выключена",
    after: `${span === "1d" ? "1 день" : `${span} мес.`}, ${(state.settings.dataArchive.kinds || []).map((kind) => ARCHIVE_LABEL[kind]).join(", ")}`,
  });
  if (!enabled) return { ok: true, message: "Автоматическая архивация выключена" };
  const created = archiveRecords(state, { actorId, months: span, kinds: selected, mode: "auto" });
  state.settings.dataArchive.lastAt = now();
  if (created.unchanged) {
    return { ok: true, message: `Автоархивация включена: записи старше ${span === "1d" ? "1 дня" : `${span} мес.`} Пока таких нет.` };
  }
  return { ok: true, message: `Автоархивация включена. ${created.message}` };
}

function runDueArchive(state) {
  const policy = state.settings?.dataArchive || {
    enabled: true,
    months: 5,
    kinds: ARCHIVE_KINDS,
  };
  if (policy.enabled === false) return { ok: true, unchanged: true };
  const created = archiveRecords(state, {
    months: policy.months || 5,
    kinds: policy.kinds || ARCHIVE_KINDS,
    mode: "auto",
  });
  if (!created.unchanged && state.settings) {
    if (!state.settings.dataArchive) {
      state.settings.dataArchive = { enabled: true, months: policy.months || 5, kinds: policy.kinds || ARCHIVE_KINDS };
    }
    state.settings.dataArchive.lastAt = now();
  }
  return created;
}

function restoreRecordArchive(state, { actorId, archiveId }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Возврат из архива", archiveId);
  const batch = (state.recordArchives || []).find((item) => item.id === archiveId);
  if (!batch) throw new Error("Архив не найден");
  let restored = 0;
  Object.entries(batch.items || {}).forEach(([kind, rows]) => {
    if (!ARCHIVE_KINDS.includes(kind)) return;
    if (!Array.isArray(state[kind])) state[kind] = [];
    const ids = new Set(state[kind].map((item) => item.id));
    rows.forEach((row) => {
      if (ids.has(row.id)) return;
      state[kind].push(row);
      restored += 1;
    });
    state[kind].sort((left, right) => new Date(right.at) - new Date(left.at));
  });
  state.recordArchives = state.recordArchives.filter((item) => item.id !== archiveId);
  audit(state, actor, {
    action: "Возврат из архива",
    entity: archiveId,
    before: "архив",
    after: `${restored} записей`,
  });
  return { ok: true, message: `${archiveId}: ${restored} записей снова в рабочем журнале` };
}

function applyRetention(state) {
  const days = state.settings.retentionDays;
  const cutoff = Date.now() - days * 86400000;
  state.backups.forEach((item) => {
    if (item.status === "success" && new Date(item.createdAt).getTime() < cutoff) {
      item.status = "expired";
    }
  });
}

function restore(state, { actorId, backupId, confirm }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Восстановление БД", backupId || "restore");
  if (confirm !== true) throw new Error("Нужно подтверждение администратора");
  const meta = state.backups.find((item) => item.id === backupId);
  if (!meta) throw new Error("Копия не найдена");
  if (meta.status !== "success") {
    log(state, "ERROR", `Restore ${backupId} отклонён: копия ${meta.status}.`);
    audit(state, actor, {
      action: "Restore отклонён",
      entity: backupId,
      before: meta.status,
      after: "копия недоступна",
    });
    return {
      ok: false,
      message: "Восстановление только из успешной и неистёкшей копии.",
    };
  }
  const archive = state.archives[backupId];
  if (!archive) {
    log(state, "ERROR", `Restore ${backupId}: файл копии отсутствует в хранилище.`);
    audit(state, actor, {
      action: "Restore отклонён",
      entity: backupId,
      before: "нет файла",
      after: "ошибка",
    });
    return { ok: false, message: "Файл резервной копии недоступен." };
  }
  if (checksum(archive) !== meta.checksum) {
    log(state, "ERROR", `Restore ${backupId}: контрольная сумма не сошлась.`);
    audit(state, actor, {
      action: "Restore отклонён",
      entity: backupId,
      before: meta.checksum,
      after: checksum(archive),
    });
    return { ok: false, message: "Целостность копии не подтверждена. База не изменена." };
  }
  const archives = state.archives;
  const backups = state.backups;
  const incoming = structuredClone(archive);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, incoming);
  state.archives = archives;
  state.backups = backups;
  const report = integrityReport(state);
  log(
    state,
    report.ok ? "INFO" : "ERROR",
    `Restore ${backupId}: проверка связей ${report.ok ? "пройдена" : "с замечаниями"}.`
  );
  audit(state, actor, {
    action: "Restore",
    entity: backupId,
    before: meta.type,
    after: report.ok ? "целостность подтверждена" : report.issues.join("; "),
  });
  return {
    ok: report.ok,
    message: report.ok
      ? `База восстановлена из ${backupId}. Связи пользователей, ролей, материалов, товаров и заказов на месте.`
      : `База восстановлена, но проверка нашла проблемы: ${report.issues.join("; ")}`,
    report,
  };
}

export function integrityReport(state) {
  const issues = [];
  const users = new Set(state.users.map((item) => item.id));
  const sellers = new Set(state.sellers.map((item) => item.id));
  const products = new Set(state.products.map((item) => item.id));
  const articles = new Set(state.articles.map((item) => item.id));
  state.users.forEach((item) => {
    if (!ROLES.includes(item.role)) issues.push(`роль ${item.id}`);
    if (item.sellerId && !sellers.has(item.sellerId)) issues.push(`продавец пользователя ${item.id}`);
  });
  state.products.forEach((item) => {
    if (!sellers.has(item.sellerId)) issues.push(`карточка ${item.id} без продавца`);
  });
  state.orders.forEach((order) => {
    if (!users.has(order.buyerId)) issues.push(`заказ ${order.id} без покупателя`);
    order.suborders.forEach((sub) => {
      if (!sellers.has(sub.sellerId)) issues.push(`субзаказ ${order.id}`);
      sub.items.forEach((item) => {
        if (!products.has(item.productId)) issues.push(`позиция ${item.productId} в ${order.id}`);
      });
    });
  });
  state.comments.forEach((item) => {
    if (!articles.has(item.articleId)) issues.push(`комментарий ${item.id} без материала`);
  });
  state.articles.forEach((article) => {
    (article.photoIds || []).forEach((photoId) => {
      if (!state.photos.some((photo) => photo.id === photoId)) {
        issues.push(`фото ${photoId} материала ${article.id}`);
      }
    });
  });
  return { ok: issues.length === 0, issues };
}

function setPolicy(state, { actorId, retentionDays, fullAt, differentialHours, journalOnCritical }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Политика backup", "settings");
  const days = Number(retentionDays);
  const hours = Number(differentialHours);
  if (!(days >= 1 && days <= 365)) throw new Error("Срок хранения от 1 до 365 дней");
  if (![6, 12, 24].includes(hours)) throw new Error("Интервал дифференциального backup: 6, 12 или 24 часа");
  state.settings.retentionDays = days;
  state.settings.fullAt = fullAt || "02:00";
  state.settings.differentialHours = hours;
  state.settings.journalOnCritical = Boolean(journalOnCritical);
  applyRetention(state);
  audit(state, actor, {
    action: "Политика хранения",
    entity: "backup-policy",
    before: "—",
    after: `${days} дней, полный в ${state.settings.fullAt}, дифф. каждые ${hours} ч`,
  });
  return { ok: true, message: "Расписание и срок хранения сохранены" };
}

function matchStatement(state, { actorId, text }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba" && actor.role !== "seller") {
    return deny(state, actor, "Импорт выписки", "payouts");
  }
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) throw new Error("Пустая выписка");
  const header = lines[0].split(",").map((cell) => cell.trim());
  let matched = 0;
  const problems = [];
  lines.slice(1).forEach((line, index) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const row = {};
    header.forEach((key, cellIndex) => {
      row[key] = cells[cellIndex] ?? "";
    });
    const payout = state.payouts.find((item) => item.id === row.payoutId);
    if (!payout) {
      problems.push(`Строка ${index + 2}: выплата не найдена`);
      return;
    }
    if (actor.role === "seller" && payout.sellerId !== actor.sellerId) {
      problems.push(`Строка ${index + 2}: чужая выплата`);
      return;
    }
    const amount = Number(row.amount);
    if (amount !== payout.net) {
      problems.push(`Строка ${index + 2}: сумма ${amount} ≠ ${payout.net}`);
      return;
    }
    if (payout.status === "open" || payout.status === "paid") {
      payout.status = "matched";
      payout.notes.push(`Выписка ${row.date || ""}`);
      matched += 1;
    }
  });
  if (!matched && problems.length) {
    return { ok: false, rollback: true, message: problems.join(". "), problems };
  }
  audit(state, actor, {
    action: "Матчинг выписки",
    entity: "payouts",
    before: "—",
    after: `${matched} выплат`,
  });
  return {
    ok: true,
    message: problems.length
      ? `Сопоставлено ${matched}. ${problems.join(". ")}`
      : `Сопоставлено ${matched} выплат`,
  };
}

function recalcPayout(state, { actorId, payoutId }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "dba") return deny(state, actor, "Перерасчёт выплаты", payoutId);
  const payout = state.payouts.find((item) => item.id === payoutId);
  if (!payout) throw new Error("Выплата не найдена");
  const before = payout.net;
  syncPayout(payout);
  syncCarry(state, payout.sellerId);
  audit(state, actor, {
    action: "Перерасчёт выплаты",
    entity: payout.id,
    before: String(before),
    after: String(payout.net),
  });
  return { ok: true, message: `${payout.id}: к выплате ${payout.net} ₽` };
}

function toggleFavorite(state, { actorId, productId }) {
  const actor = requireUser(state, actorId);
  if (!["buyer", "reader"].includes(actor.role)) {
    return deny(state, actor, "Избранное", productId || "product");
  }
  if (!state.products.some((item) => item.id === productId)) throw new Error("Товар не найден");
  const list = Array.isArray(actor.preferences) ? actor.preferences : [];
  const key = `fav:${productId}`;
  actor.preferences = list.includes(key) ? list.filter((item) => item !== key) : [...list, key];
  return { ok: true, message: actor.preferences.includes(key) ? "Добавлено в избранное" : "Убрано из избранного" };
}

function subscribe(state, { actorId, news, events }) {
  const actor = requireUser(state, actorId);
  if (!["buyer", "reader"].includes(actor.role)) {
    return deny(state, actor, "Подписка", actor.id);
  }
  state.subscriptions[actor.id] = { news: Boolean(news), events: Boolean(events) };
  return { ok: true, message: "Подписка сохранена" };
}

function addObservation(state, { actorId, text, date }) {
  const actor = requireUser(state, actorId);
  if (actor.role !== "buyer") return deny(state, actor, "Журнал наблюдений", actor.id);
  if (!text?.trim()) throw new Error("Запишите, что видели");
  const list = state.observations[actor.id] || [];
  list.unshift({
    id: `OBS-${state.seq++}`,
    date: date || new Date().toISOString().slice(0, 10),
    text: text.trim(),
  });
  state.observations[actor.id] = list;
  return { ok: true, message: "Наблюдение записано" };
}

function markRead(state, { actorId, articleId }) {
  const article = state.articles.find((item) => item.id === articleId);
  if (!article || !["published", "scheduled"].includes(article.status) && article.status !== "published") {
    return { ok: true, message: "" };
  }
  if (article.status !== "published") return { ok: true, message: "" };
  article.reads += 1;
  if (!Array.isArray(article.readerIds)) article.readerIds = [];
  if (actorId && !article.readerIds.includes(actorId)) article.readerIds.push(actorId);
  return { ok: true, message: "" };
}

function probeForeign(state, { actorId }) {
  const actor = requireUser(state, actorId);
  return deny(
    state,
    actor,
    "Запрос покупателей другого продавца",
    "buyers?category=optics&seller=S-OPT"
  );
}

export { createSeed };
