
BEGIN;

CREATE TABLE пользователь (
    код_пользователя  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    логин             varchar(64)  NOT NULL UNIQUE,
    электронная_почта varchar(255) NOT NULL UNIQUE,
    роль              varchar(32)  NOT NULL,
    CONSTRAINT пользователь_роль_chk CHECK (
        роль IN (
            'Администратор',
            'Модератор',
            'Редактор',
            'Продавец',
            'Покупатель',
            'Читатель'
        )
    )
);


CREATE TABLE астрономическое_событие (
    код_события   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    название      varchar(255) NOT NULL,
    тип_события   varchar(64)  NOT NULL,
    дата_начала   date         NOT NULL,
    дата_окончания date,
    описание      text,
    CONSTRAINT событие_даты_chk CHECK (
        дата_окончания IS NULL OR дата_окончания >= дата_начала
    )
);

CREATE TABLE медиа_контент_nasa (
    код_медиа      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    название       varchar(255) NOT NULL,
    описание       text,
    дата_получения date         NOT NULL,
    -- необязательная связь с событием (кружок на линии ERD)
    код_события    integer REFERENCES астрономическое_событие (код_события)
);

CREATE TABLE статья (
    код_статьи         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_редактора      integer      NOT NULL REFERENCES пользователь (код_пользователя),
    заголовок          varchar(255) NOT NULL,
    содержание         text         NOT NULL,
    статус_публикации  varchar(32)  NOT NULL DEFAULT 'черновик',
    дата_публикации    timestamptz,
    CONSTRAINT статья_статус_chk CHECK (
        статус_публикации IN (
            'черновик', 'на_модерации', 'опубликована', 'отложена', 'снята'
        )
    )
);

CREATE TABLE статья_медиа (
    код_статьи integer NOT NULL REFERENCES статья (код_статьи) ON DELETE CASCADE,
    код_медиа  integer NOT NULL REFERENCES медиа_контент_nasa (код_медиа),
    PRIMARY KEY (код_статьи, код_медиа)
);

CREATE TABLE комментарий (
    код_комментария            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_статьи                 integer NOT NULL REFERENCES статья (код_статьи),
    код_пользователя           integer NOT NULL REFERENCES пользователь (код_пользователя),
    код_родительского_комментария integer REFERENCES комментарий (код_комментария),
    текст                      text    NOT NULL,
    дата_создания              timestamptz NOT NULL DEFAULT now(),
    статус                     varchar(32) NOT NULL DEFAULT 'на_модерации',
    CONSTRAINT комментарий_статус_chk CHECK (
        статус IN ('на_модерации', 'опубликован', 'скрыт')
    )
);

CREATE TABLE модерация_статьи (
    код_проверки    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_статьи      integer NOT NULL REFERENCES статья (код_статьи),
    код_модератора  integer NOT NULL REFERENCES пользователь (код_пользователя),
    статус          varchar(32) NOT NULL,
    причина_решения text,
    дата_решения    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT модерация_статьи_статус_chk CHECK (
        статус IN ('на_рассмотрении', 'одобрена', 'отклонена')
    ),
    CONSTRAINT модерация_статьи_причина_chk CHECK (
        статус <> 'отклонена' OR причина_решения IS NOT NULL
    )
);



CREATE TABLE купон (
    код_купона          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_события         integer REFERENCES астрономическое_событие (код_события),
    код_создателя       integer NOT NULL REFERENCES пользователь (код_пользователя),
    промокод            varchar(32) NOT NULL UNIQUE, -- второе поле «Код купона» на схеме
    процент_скидки      numeric(5, 2) NOT NULL,
    лимит_использования integer NOT NULL,
    CONSTRAINT купон_процент_chk CHECK (процент_скидки > 0 AND процент_скидки <= 100),
    CONSTRAINT купон_лимит_chk CHECK (лимит_использования > 0)
);

CREATE TABLE заказ (
    код_заказа      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_покупателя  integer NOT NULL REFERENCES пользователь (код_пользователя),
    дата_создания   timestamptz NOT NULL DEFAULT now(),
    статус          varchar(32) NOT NULL DEFAULT 'создан',
    итоговая_сумма  numeric(12, 2) NOT NULL,
    код_купона      integer REFERENCES купон (код_купона),
    CONSTRAINT заказ_статус_chk CHECK (
        статус IN ('создан', 'оплачен', 'выполнен', 'отменён', 'возвращён')
    ),
    CONSTRAINT заказ_сумма_chk CHECK (итоговая_сумма >= 0)
);

CREATE TABLE товар (
    код_товара            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_продавца          integer NOT NULL REFERENCES пользователь (код_пользователя),
    название              varchar(255) NOT NULL,
    описание              text,
    цена                  numeric(12, 2) NOT NULL,
    остаток               integer NOT NULL DEFAULT 0,
    признак_хрупкости     boolean NOT NULL DEFAULT false,
    комментарий_к_товару  text,
    статус                varchar(32) NOT NULL DEFAULT 'черновик',
    CONSTRAINT товар_цена_chk CHECK (цена > 0),
    CONSTRAINT товар_остаток_chk CHECK (остаток >= 0),
    CONSTRAINT товар_статус_chk CHECK (
        статус IN ('черновик', 'на_модерации', 'опубликован', 'снят')
    )
);

CREATE TABLE заказ_продавца (
    код_подзаказа  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_заказа     integer NOT NULL REFERENCES заказ (код_заказа),
    код_продавца   integer NOT NULL REFERENCES пользователь (код_пользователя),
    статус         varchar(32) NOT NULL DEFAULT 'создан',
    сумма          numeric(12, 2) NOT NULL,
    CONSTRAINT подзаказ_статус_chk CHECK (
        статус IN ('создан', 'оплачен', 'выполнен', 'отменён', 'возвращён')
    ),
    CONSTRAINT подзаказ_сумма_chk CHECK (сумма >= 0),
    CONSTRAINT подзаказ_уникальность UNIQUE (код_заказа, код_продавца)
);

CREATE TABLE модерация_товара (
    код_проверки    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_товара      integer NOT NULL REFERENCES товар (код_товара),
    код_модератора  integer NOT NULL REFERENCES пользователь (код_пользователя),
    статус          varchar(32) NOT NULL,
    причина_решения text,
    дата_решения    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT модерация_товара_статус_chk CHECK (
        статус IN ('на_рассмотрении', 'одобрена', 'отклонена')
    ),
    CONSTRAINT модерация_товара_причина_chk CHECK (
        статус <> 'отклонена' OR причина_решения IS NOT NULL
    )
);

CREATE TABLE корзина (
    код_корзины      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_пользователя integer NOT NULL REFERENCES пользователь (код_пользователя),
    код_товара       integer NOT NULL REFERENCES товар (код_товара),
    позиция_корзины  integer NOT NULL,
    количество       integer NOT NULL,
    CONSTRAINT корзина_количество_chk CHECK (количество > 0),
    CONSTRAINT корзина_позиция_уникальна UNIQUE (код_пользователя, код_товара)
);

-- 1:1, код товара одновременно первичный и внешний ключ
CREATE TABLE атрибуты_мерча (
    код_товара integer PRIMARY KEY REFERENCES товар (код_товара) ON DELETE CASCADE,
    размер     varchar(32) NOT NULL,
    материал   varchar(64) NOT NULL
);

CREATE TABLE атрибуты_оптики (
    код_товара             integer PRIMARY KEY REFERENCES товар (код_товара) ON DELETE CASCADE,
    апертура               numeric(8, 2) NOT NULL,
    фокусное_расстояние    numeric(8, 2) NOT NULL,
    тип_оптической_схемы   varchar(64) NOT NULL,
    CONSTRAINT оптика_апертура_chk CHECK (апертура > 0),
    CONSTRAINT оптика_фокус_chk CHECK (фокусное_расстояние > 0)
);

CREATE TABLE изображение_товара (
    код_изображения integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_товара      integer NOT NULL REFERENCES товар (код_товара) ON DELETE CASCADE,
    ссылка          varchar(500) NOT NULL
);

CREATE TABLE позиция_заказа (
    код_позиции          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_подзаказа        integer NOT NULL REFERENCES заказ_продавца (код_подзаказа),
    код_товара           integer NOT NULL REFERENCES товар (код_товара),
    количество           integer NOT NULL,
    цена_на_момент_покупки numeric(12, 2) NOT NULL,
    сумма                numeric(12, 2) GENERATED ALWAYS AS
                         (количество * цена_на_момент_покупки) STORED,
    CONSTRAINT позиция_количество_chk CHECK (количество > 0),
    CONSTRAINT позиция_цена_chk CHECK (цена_на_момент_покупки > 0),
    CONSTRAINT позиция_товар_в_подзаказе UNIQUE (код_подзаказа, код_товара)
);

CREATE TABLE выплата_продавцу (
    код_выплаты    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_продавца   integer NOT NULL REFERENCES пользователь (код_пользователя),
    код_подзаказа  integer NOT NULL REFERENCES заказ_продавца (код_подзаказа),
    период         varchar(16) NOT NULL,
    сумма_комиссии numeric(12, 2) NOT NULL,
    статус         varchar(32) NOT NULL DEFAULT 'открыта',
    CONSTRAINT выплата_комиссия_chk CHECK (сумма_комиссии >= 0),
    CONSTRAINT выплата_статус_chk CHECK (
        статус IN ('открыта', 'выплачена', 'удержана')
    )
);

CREATE TABLE возврат_спор (
    код_возврата                     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    код_позиции_заказа               integer NOT NULL REFERENCES позиция_заказа (код_позиции),
    код_покупателя                   integer NOT NULL REFERENCES пользователь (код_пользователя),
    код_пользователя_решающего_спор  integer REFERENCES пользователь (код_пользователя),
    причина                          text NOT NULL,
    статус                           varchar(32) NOT NULL DEFAULT 'заявлен',
    решение                          text,
    сумма_компенсации                numeric(12, 2),
    CONSTRAINT возврат_статус_chk CHECK (
        статус IN (
            'заявлен', 'на_рассмотрении', 'одобрен', 'отклонён', 'деньги_возвращены'
        )
    ),
    CONSTRAINT возврат_сумма_chk CHECK (
        сумма_компенсации IS NULL OR сумма_компенсации >= 0
    )
);

-- товар не может быть одновременно мерчем и оптикой
CREATE OR REPLACE FUNCTION товар_один_вид()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM атрибуты_мерча m
        JOIN атрибуты_оптики o ON o.код_товара = m.код_товара
        WHERE m.код_товара = NEW.код_товара
    ) THEN
        RAISE EXCEPTION 'У товара % не могут быть и атрибуты мерча, и атрибуты оптики', NEW.код_товара;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER атрибуты_мерча_вид
    AFTER INSERT OR UPDATE ON атрибуты_мерча
    FOR EACH ROW EXECUTE FUNCTION товар_один_вид();

CREATE TRIGGER атрибуты_оптики_вид
    AFTER INSERT OR UPDATE ON атрибуты_оптики
    FOR EACH ROW EXECUTE FUNCTION товар_один_вид();

CREATE INDEX статья_редактор_idx ON статья (код_редактора);
CREATE INDEX комментарий_статья_idx ON комментарий (код_статьи);
CREATE INDEX заказ_покупатель_idx ON заказ (код_покупателя);
CREATE INDEX товар_продавец_idx ON товар (код_продавца);
CREATE INDEX подзаказ_заказ_idx ON заказ_продавца (код_заказа);
CREATE INDEX позиция_подзаказ_idx ON позиция_заказа (код_подзаказа);


INSERT INTO пользователь (логин, электронная_почта, роль) VALUES
    ('dba',     'dba@astrohub.ru',            'Администратор'),
    ('marina',  'mod@astrohub.ru',            'Модератор'),
    ('ilya',    'editor@astrohub.ru',         'Редактор'),
    ('zenit',   'seller@optics.astrohub.ru',  'Продавец'),
    ('orbita',  'seller@merch.astrohub.ru',   'Продавец'),
    ('alisa',   'buyer@astrohub.ru',          'Покупатель'),
    ('pavel',   'reader@astrohub.ru',         'Читатель');

INSERT INTO астрономическое_событие (название, тип_события, дата_начала, дата_окончания, описание)
VALUES (
    'Персеиды',
    'метеорный поток',
    DATE '2026-08-12',
    DATE '2026-08-13',
    'Максимум потока. К событию привязан купон PERSEID20.'
);

INSERT INTO медиа_контент_nasa (название, описание, дата_получения, код_события)
VALUES (
    'Столпы Творения',
    'Кэш APOD, область звездообразования.',
    DATE '2026-10-08',
    1
);

INSERT INTO статья (код_редактора, заголовок, содержание, статус_публикации, дата_публикации)
VALUES (
    3,
    'Как выбрать телескоп для новичка',
    'Начните с апертуры 114–150 мм и простой монтировки.',
    'опубликована',
    TIMESTAMPTZ '2026-09-28 09:00+03'
);

INSERT INTO статья_медиа (код_статьи, код_медиа) VALUES (1, 1);

INSERT INTO комментарий (код_статьи, код_пользователя, текст, статус)
VALUES (1, 6, 'Взяла 114 мм после этой статьи.', 'опубликован');

INSERT INTO модерация_статьи (код_статьи, код_модератора, статус, причина_решения)
VALUES (1, 2, 'одобрена', NULL);

INSERT INTO купон (код_события, код_создателя, промокод, процент_скидки, лимит_использования)
VALUES (1, 3, 'PERSEID20', 20, 100);

INSERT INTO товар (
    код_продавца, название, описание, цена, остаток,
    признак_хрупкости, комментарий_к_товару, статус
) VALUES
    (4, 'Телескоп Celestron 114EQ', 'Рефлектор Ньютона, апертура 114 мм.', 25000, 8, true,  'Труба в заводской пене.', 'опубликован'),
    (5, 'Худи «Персеиды»',           'Тёплое худи к августовскому потоку.', 3200,  14, false, 'Плотность 320 г/м².',     'опубликован');

INSERT INTO атрибуты_оптики (код_товара, апертура, фокусное_расстояние, тип_оптической_схемы)
VALUES (1, 114, 900, 'Ньютон');

INSERT INTO атрибуты_мерча (код_товара, размер, материал)
VALUES (2, 'M', 'хлопок');

INSERT INTO изображение_товара (код_товара, ссылка) VALUES
    (1, 'https://cdn.astrohub.local/tel-114.jpg'),
    (2, 'https://cdn.astrohub.local/hoodie-m.jpg');

INSERT INTO модерация_товара (код_товара, код_модератора, статус)
VALUES (1, 2, 'одобрена'), (2, 2, 'одобрена');

INSERT INTO корзина (код_пользователя, код_товара, позиция_корзины, количество)
VALUES (6, 1, 1, 1), (6, 2, 2, 1);

INSERT INTO заказ (код_покупателя, статус, итоговая_сумма, код_купона)
VALUES (6, 'оплачен', 22560, 1);

INSERT INTO заказ_продавца (код_заказа, код_продавца, статус, сумма)
VALUES (1, 4, 'оплачен', 25000), (1, 5, 'оплачен', 3200);

INSERT INTO позиция_заказа (код_подзаказа, код_товара, количество, цена_на_момент_покупки)
VALUES (1, 1, 1, 25000), (2, 2, 1, 3200);

INSERT INTO выплата_продавцу (код_продавца, код_подзаказа, период, сумма_комиссии, статус)
VALUES
    (4, 1, '2026-10', 3000, 'открыта'),
    (5, 2, '2026-10', 480,  'открыта');

INSERT INTO возврат_спор (
    код_позиции_заказа, код_покупателя, код_пользователя_решающего_спор,
    причина, статус, решение, сумма_компенсации
) VALUES (
    1, 6, 4,
    'Брак линзы',
    'на_рассмотрении',
    NULL,
    NULL
);

COMMIT;