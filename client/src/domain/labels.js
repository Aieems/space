export const ROLES = ["reader", "buyer", "seller", "editor", "moderator", "dba"];

export const ROLE_LABEL = {
  reader: "Читатель",
  buyer: "Покупатель",
  seller: "Продавец",
  editor: "Редактор",
  moderator: "Модератор",
  dba: "Администратор БД",
};

export const ORDER_STATUS = {
  created: "Создан",
  paid: "Оплачен",
  fulfilled: "Выполнен",
  cancelled: "Отменён",
  returned: "Возвращён",
};

export const PRODUCT_STATUS = {
  draft: "Черновик",
  moderation: "На модерации",
  published: "Опубликован",
  unpublished: "Снят с публикации",
};

export const RETURN_STATUS = {
  requested: "Заявлен",
  review: "На рассмотрении",
  approved: "Одобрен",
  rejected: "Отклонён",
  refunded: "Деньги возвращены",
};

export const BACKUP_TYPE = {
  full: "Полный",
  differential: "Дифференциальный",
  journal: "Журнальный",
};

export const CATEGORY_LABEL = {
  optics: "Оптика",
  merch: "Мерч",
  accessories: "Аксессуары",
};

export function rub(value) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function formatWhen(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function maskPhone(phone) {
  if (!phone) return "—";
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length < 4) return "•••";
  return `+${digits.slice(0, 1)} *** *** ${digits.slice(-2)}`;
}

export function maskEmail(email) {
  const value = String(email || "");
  const [name, host] = value.split("@");
  if (!host) return "•••";
  const head = name.slice(0, 1) || "•";
  return `${head}•••@${host}`;
}

export function userPulse(user, audit = []) {
  if (user.blocked) return { key: "blocked", label: "Заблокирован", tone: "bad", last: user.lastSeen || null };
  const times = [];
  if (user.lastSeen) times.push(new Date(user.lastSeen).getTime());
  audit.forEach((row) => {
    if (row.actorId === user.id && row.at) times.push(new Date(row.at).getTime());
  });
  const last = times.filter((stamp) => Number.isFinite(stamp)).sort((left, right) => right - left)[0];
  if (!last) return { key: "stale", label: "Устаревший", tone: "warn", last: null };
  const days = (Date.now() - last) / 86400000;
  if (days <= 7) return { key: "active", label: "Активный", tone: "ok", last };
  if (days <= 30) return { key: "quiet", label: "Давно не входил", tone: "warn", last };
  return { key: "stale", label: "Устаревший", tone: "bad", last };
}

export function payoutNet(payout) {
  const raw =
    payout.gross - payout.commission - payout.holds + payout.adjustments;
  return {
    raw,
    net: Math.max(0, raw),
    carryOut: raw < 0 ? -raw : 0,
  };
}
