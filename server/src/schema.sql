-- Таблицы базы space. Текстовые коды совпадают с идентификаторами сайта (U-BUY, P-114).

CREATE TABLE IF NOT EXISTS "продавец" (
    "код" text PRIMARY KEY,
    "название" text NOT NULL,
    "вид" text NOT NULL,
    "договор" text NOT NULL,
    "ставка_комиссии" numeric(6, 4) NOT NULL,
    "статус" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "пользователь" (
    "код_пользователя" text PRIMARY KEY,
    "логин" text NOT NULL UNIQUE,
    "электронная_почта" text NOT NULL UNIQUE,
    "роль" text NOT NULL,
    "имя" text NOT NULL,
    "пароль" text NOT NULL,
    "заблокирован" boolean NOT NULL DEFAULT false,
    "телефон" text,
    "город" text,
    "код_продавца" text REFERENCES "продавец" ("код"),
    "предпочтения" jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS "астрономическое_событие" (
    "код_события" text PRIMARY KEY,
    "название" text NOT NULL,
    "тип_события" text NOT NULL,
    "дата_начала" date NOT NULL,
    "дата_окончания" date,
    "описание" text
);

CREATE TABLE IF NOT EXISTS "медиа_контент_nasa" (
    "код_медиа" text PRIMARY KEY,
    "название" text NOT NULL,
    "описание" text,
    "дата_получения" date,
    "источник" text,
    "тон" text,
    "код_события" text REFERENCES "астрономическое_событие" ("код_события"),
    "код_статьи" text
);

CREATE TABLE IF NOT EXISTS "статья" (
    "код_статьи" text PRIMARY KEY,
    "код_редактора" text NOT NULL REFERENCES "пользователь" ("код_пользователя"),
    "вид" text NOT NULL,
    "заголовок" text NOT NULL,
    "лид" text,
    "содержание" text NOT NULL,
    "статус_публикации" text NOT NULL DEFAULT 'черновик',
    "дата_публикации" timestamptz,
    "коды_товаров" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "коды_фото" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "прочтения" integer NOT NULL DEFAULT 0,
    "читатели" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "покупки_из_текста" integer NOT NULL DEFAULT 0,
    "версия" integer NOT NULL DEFAULT 1,
    "версии" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "причина_отказа" text
);

CREATE TABLE IF NOT EXISTS "статья_медиа" (
    "код_статьи" text NOT NULL REFERENCES "статья" ("код_статьи") ON DELETE CASCADE,
    "код_медиа" text NOT NULL REFERENCES "медиа_контент_nasa" ("код_медиа") ON DELETE CASCADE,
    PRIMARY KEY ("код_статьи", "код_медиа")
);

CREATE TABLE IF NOT EXISTS "комментарий" (
    "код_комментария" text PRIMARY KEY,
    "код_статьи" text NOT NULL REFERENCES "статья" ("код_статьи") ON DELETE CASCADE,
    "код_пользователя" text REFERENCES "пользователь" ("код_пользователя"),
    "код_родительского_комментария" text,
    "имя_автора" text NOT NULL,
    "текст" text NOT NULL,
    "дата_создания" timestamptz NOT NULL DEFAULT now(),
    "статус" text NOT NULL DEFAULT 'на_модерации'
);

CREATE TABLE IF NOT EXISTS "модерация_статьи" (
    "код_проверки" text PRIMARY KEY,
    "код_статьи" text NOT NULL REFERENCES "статья" ("код_статьи") ON DELETE CASCADE,
    "код_модератора" text REFERENCES "пользователь" ("код_пользователя"),
    "статус" text NOT NULL,
    "причина_решения" text,
    "дата_решения" timestamptz
);

CREATE TABLE IF NOT EXISTS "купон" (
    "код_купона" text PRIMARY KEY,
    "код_события" text REFERENCES "астрономическое_событие" ("код_события"),
    "код_создателя" text REFERENCES "пользователь" ("код_пользователя"),
    "промокод" text NOT NULL UNIQUE,
    "процент_скидки" numeric(5, 2) NOT NULL,
    "минимум_корзины" numeric(12, 2) NOT NULL DEFAULT 0,
    "лимит_использования" integer NOT NULL,
    "использовано" integer NOT NULL DEFAULT 0,
    "активен" boolean NOT NULL DEFAULT true,
    "действует_до" date,
    "пользователи" jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS "товар" (
    "код_товара" text PRIMARY KEY,
    "артикул" text NOT NULL UNIQUE,
    "код_продавца" text NOT NULL REFERENCES "продавец" ("код"),
    "название" text NOT NULL,
    "описание" text,
    "цена" numeric(12, 2) NOT NULL,
    "остаток" integer NOT NULL DEFAULT 0,
    "резерв" integer NOT NULL DEFAULT 0,
    "категория" text NOT NULL,
    "признак_хрупкости" boolean NOT NULL DEFAULT false,
    "комментарий_к_товару" text,
    "статус" text NOT NULL DEFAULT 'черновик',
    "версия" integer NOT NULL DEFAULT 1,
    "версии" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "причина_отказа" text
);

CREATE TABLE IF NOT EXISTS "атрибуты_мерча" (
    "код_товара" text PRIMARY KEY REFERENCES "товар" ("код_товара") ON DELETE CASCADE,
    "размер" text NOT NULL,
    "материал" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "атрибуты_оптики" (
    "код_товара" text PRIMARY KEY REFERENCES "товар" ("код_товара") ON DELETE CASCADE,
    "апертура" numeric(8, 2) NOT NULL,
    "фокусное_расстояние" numeric(8, 2) NOT NULL,
    "тип_оптической_схемы" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "изображение_товара" (
    "код_изображения" text PRIMARY KEY,
    "код_товара" text NOT NULL REFERENCES "товар" ("код_товара") ON DELETE CASCADE,
    "ссылка" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "модерация_товара" (
    "код_проверки" text PRIMARY KEY,
    "код_товара" text NOT NULL REFERENCES "товар" ("код_товара") ON DELETE CASCADE,
    "код_модератора" text REFERENCES "пользователь" ("код_пользователя"),
    "статус" text NOT NULL,
    "причина_решения" text,
    "дата_решения" timestamptz
);

CREATE TABLE IF NOT EXISTS "заказ" (
    "код_заказа" text PRIMARY KEY,
    "код_покупателя" text NOT NULL REFERENCES "пользователь" ("код_пользователя"),
    "дата_создания" timestamptz NOT NULL DEFAULT now(),
    "статус" text NOT NULL DEFAULT 'создан',
    "итоговая_сумма" numeric(12, 2) NOT NULL,
    "адрес" text,
    "код_купона" text REFERENCES "купон" ("код_купона"),
    "скидка" numeric(12, 2) NOT NULL DEFAULT 0,
    "оплата" jsonb NOT NULL,
    "история" jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS "заказ_продавца" (
    "код_подзаказа" text PRIMARY KEY,
    "код_заказа" text NOT NULL REFERENCES "заказ" ("код_заказа") ON DELETE CASCADE,
    "код_продавца" text NOT NULL REFERENCES "продавец" ("код"),
    "статус" text NOT NULL,
    "сумма" numeric(12, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS "позиция_заказа" (
    "код_позиции" text PRIMARY KEY,
    "код_подзаказа" text NOT NULL REFERENCES "заказ_продавца" ("код_подзаказа") ON DELETE CASCADE,
    "код_товара" text NOT NULL REFERENCES "товар" ("код_товара"),
    "название" text NOT NULL,
    "количество" integer NOT NULL,
    "цена_на_момент_покупки" numeric(12, 2) NOT NULL,
    "сумма" numeric(12, 2) NOT NULL,
    "ставка_комиссии" numeric(6, 4) NOT NULL,
    "хрупкий" boolean NOT NULL DEFAULT false,
    "категория" text
);

CREATE TABLE IF NOT EXISTS "корзина" (
    "код_корзины" text PRIMARY KEY,
    "код_пользователя" text NOT NULL REFERENCES "пользователь" ("код_пользователя") ON DELETE CASCADE,
    "код_товара" text NOT NULL REFERENCES "товар" ("код_товара"),
    "позиция_корзины" integer NOT NULL,
    "количество" integer NOT NULL,
    UNIQUE ("код_пользователя", "код_товара")
);

CREATE TABLE IF NOT EXISTS "возврат_спор" (
    "код_возврата" text PRIMARY KEY,
    "код_позиции_заказа" text REFERENCES "позиция_заказа" ("код_позиции"),
    "код_заказа" text REFERENCES "заказ" ("код_заказа"),
    "код_покупателя" text NOT NULL REFERENCES "пользователь" ("код_пользователя"),
    "код_продавца" text REFERENCES "продавец" ("код"),
    "код_товара" text REFERENCES "товар" ("код_товара"),
    "название" text,
    "количество" integer,
    "цена" numeric(12, 2),
    "ставка_комиссии" numeric(6, 4),
    "код_пользователя_решающего_спор" text REFERENCES "пользователь" ("код_пользователя"),
    "причина" text NOT NULL,
    "комментарий" text,
    "статус" text NOT NULL DEFAULT 'заявлен',
    "решение" text,
    "сумма_компенсации" numeric(12, 2),
    "списание_продавца" numeric(12, 2),
    "возврат_комиссии" numeric(12, 2),
    "создан" timestamptz,
    "решён" timestamptz
);

CREATE TABLE IF NOT EXISTS "выплата_продавцу" (
    "код_выплаты" text PRIMARY KEY,
    "код_продавца" text NOT NULL REFERENCES "продавец" ("код"),
    "код_подзаказа" text REFERENCES "заказ_продавца" ("код_подзаказа"),
    "период" text NOT NULL,
    "оплачено" numeric(12, 2) NOT NULL DEFAULT 0,
    "сумма_комиссии" numeric(12, 2) NOT NULL DEFAULT 0,
    "удержания" numeric(12, 2) NOT NULL DEFAULT 0,
    "корректировки" numeric(12, 2) NOT NULL DEFAULT 0,
    "к_выплате" numeric(12, 2) NOT NULL DEFAULT 0,
    "перенос" numeric(12, 2) NOT NULL DEFAULT 0,
    "статус" text NOT NULL DEFAULT 'открыта',
    "заметки" jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS "резервная_копия" (
    "код" text PRIMARY KEY,
    "тип" text NOT NULL,
    "создана" timestamptz NOT NULL,
    "размер" integer NOT NULL DEFAULT 0,
    "статус" text NOT NULL,
    "ошибка" text,
    "контрольная_сумма" text,
    "примечание" text,
    "по_расписанию" boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS "архив_копии" (
    "код" text PRIMARY KEY REFERENCES "резервная_копия" ("код") ON DELETE CASCADE,
    "данные" jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS "аудит" (
    "код" text PRIMARY KEY,
    "когда" timestamptz NOT NULL,
    "код_пользователя" text,
    "кто" text,
    "действие" text NOT NULL,
    "объект" text,
    "до" text,
    "после" text,
    "ip" text,
    "ua" text
);

CREATE TABLE IF NOT EXISTS "журнал" (
    "код" text PRIMARY KEY,
    "уровень" text NOT NULL,
    "когда" timestamptz NOT NULL,
    "сообщение" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "уведомление" (
    "код" text PRIMARY KEY,
    "код_пользователя" text REFERENCES "пользователь" ("код_пользователя") ON DELETE CASCADE,
    "текст" text NOT NULL,
    "когда" timestamptz NOT NULL,
    "прочитано" boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS "наблюдение" (
    "код" text PRIMARY KEY,
    "код_пользователя" text NOT NULL REFERENCES "пользователь" ("код_пользователя") ON DELETE CASCADE,
    "дата" date,
    "текст" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "подписка" (
    "код_пользователя" text PRIMARY KEY REFERENCES "пользователь" ("код_пользователя") ON DELETE CASCADE,
    "новости" boolean NOT NULL DEFAULT false,
    "события" boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS "настройка" (
    "id" integer PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
    "nasa" jsonb NOT NULL,
    "параметры" jsonb NOT NULL,
    "seq" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS archived_records (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_table text NOT NULL,
    source_id text NOT NULL,
    reason text NOT NULL,
    payload jsonb NOT NULL,
    archived_by text,
    archived_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "снимок" (
    "id" integer PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
    "данные" jsonb NOT NULL,
    "обновлён" timestamptz NOT NULL DEFAULT now()
);
