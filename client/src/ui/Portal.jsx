import { useEffect, useMemo, useRef, useState } from "react";
import ModelViewer from "../components/ModelViewer/ModelViewer";
import IntroSection from "../components/IntroSection/IntroSection";
import Calendar from "../components/Calendar/Calendar";
import { useStore } from "../domain/Store";
import { ROLE_LABEL, rub } from "../domain/labels";
import { Cover, categoryName, toneFor } from "./bits";
import { Lightbox, PhotoCard } from "./Photos";
import { drawMoon, moonPhase, nextEvent } from "./sky";
import { useNasaPhotos } from "./useNasa";

function useNasaEvents() {
  const [nasaEvents, setNasaEvents] = useState([]);
  const [nasaNote, setNasaNote] = useState("");
  useEffect(() => {
    let cancel = false;
    fetch("/api/nasa/events")
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "События NASA недоступны");
        return body;
      })
      .then((body) => {
        if (!cancel) setNasaEvents(body.events || []);
      })
      .catch((error) => {
        if (!cancel) setNasaNote(error.message || "События NASA недоступны");
      });
    return () => {
      cancel = true;
    };
  }, []);
  return { nasaEvents, nasaNote };
}

function MoonFace({ age, name }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    drawMoon(canvas.getContext("2d"), canvas.width, age);
  }, [age]);
  return <canvas ref={ref} className="moon-face" width={208} height={208} aria-label={name} />;
}

export function Home() {
  const { state, user, go } = useStore();
  const { photos: live } = useNasaPhotos(state.nasa?.online);
  const { nasaEvents, nasaNote } = useNasaEvents();
  const [open, setOpen] = useState(null);
  const news = state.articles.filter((item) => item.status === "published").slice(0, 3);
  const photos = (live?.length ? live : state.photos).slice(0, 3);
  const apod = (live?.length ? live : state.photos).find((item) => item.image) || null;
  const todayKey = new Date().toISOString().slice(0, 10);
  const events = [...state.events, ...nasaEvents]
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((item) => item.date >= todayKey)
    .slice(0, 3);
  const upcoming = nextEvent([...state.events, ...nasaEvents]);
  const moon = moonPhase();
  const products = state.products.filter((item) => item.status === "published").slice(0, 3);

  return (
    <>
      <section className="hero">
        <ModelViewer />
        <IntroSection />
      </section>
      <div className="page" style={{ paddingTop: 48 }}>
        {apod && (
          <section className="apod" style={{ marginTop: 28 }}>
            <button className="card" style={{ padding: 0 }} onClick={() => setOpen(apod)}>
              <img
                src={apod.hdurl || apod.image}
                alt={apod.title}
                onError={(event) => {
                  const img = event.currentTarget;
                  if (img.dataset.fallback) return;
                  img.dataset.fallback = "1";
                  img.src = img.src.replace(/~(large|medium)\./, "~thumb.");
                }}
              />
            </button>
            <div className="panel">
              <p className="kicker">Снимок NASA</p>
              <h2>{apod.title}</h2>
              <p>{String(apod.description || "").slice(0, 320)}</p>
              <p className="muted">{apod.date} · {state.nasa.online ? "кадр пришёл из API NASA" : "показан сохранённый кадр"}</p>
              <button className="btn" onClick={() => setOpen(apod)}>Открыть снимок</button>
            </div>
          </section>
        )}
        <div className="sky-row">
          <div className="panel moon-panel">
            <MoonFace age={moon.age} name={moon.name} />
            <div>
              <p className="kicker">Небо сегодня</p>
              <h3 style={{ textTransform: "capitalize" }}>{moon.name}</h3>
              <p className="muted">Возраст Луны {moon.age} сут · освещено около {moon.illumination}%.</p>
            </div>
          </div>
          <div className="panel">
            <p className="kicker">Ближайшее событие</p>
            {upcoming ? (
              <>
                <h3>{upcoming.title}</h3>
                <p className="muted">{upcoming.date} · {upcoming.description}</p>
                <button className="btn ghost" onClick={() => go("calendar")}>Открыть календарь</button>
              </>
            ) : <p className="muted">Ближайших событий нет.</p>}
          </div>
        </div>

        <div className="section-head">
          <div>
            <p className="kicker">Медиа</p>
            <h2>Лента портала</h2>
          </div>
          <button className="btn ghost" onClick={() => go("news")}>Все материалы</button>
        </div>
        <div className="grid cards">
          {news.map((item) => (
            <button key={item.id} className="card" onClick={() => go("article", { id: item.id })}>
              <Cover image={item.image} tone={item.kind === "news" ? "violet" : "amber"} kicker={item.kind === "news" ? "Новость" : "Статья"} title={item.title} />
              <p className="muted">{item.lead}</p>
            </button>
          ))}
        </div>

        <div className="section-head" style={{ marginTop: 48 }}>
          <div>
            <p className="kicker">NASA</p>
            <h2>{state.nasa.online ? "Снимки из API" : "Сохранённые снимки"}</h2>
          </div>
          <button className="btn ghost" onClick={() => go("gallery")}>Открыть галерею</button>
        </div>
        <div className="grid cards">
          {photos.map((photo) => (
            <PhotoCard key={photo.id} photo={photo} onOpen={setOpen} />
          ))}
        </div>

        <div className="grid two" style={{ marginTop: 48 }}>
          <div>
            <div className="section-head">
              <div>
                <p className="kicker">Небо</p>
                <h2>Ближайшие события</h2>
              </div>
              <button className="btn ghost" onClick={() => go("calendar")}>Календарь</button>
            </div>
            <div className="list" style={{ marginTop: 16 }}>
              {events.map((event) => (
                <div key={event.id} className="panel">
                  <b>{event.date}</b>
                  <div>{event.title}</div>
                  <p className="muted">{event.description}</p>
                </div>
              ))}
              {!events.length && (
                <p className="muted">{nasaNote || "Ближайшие сближения NASA ещё загружаются."}</p>
              )}
            </div>
          </div>
          <div>
            <div className="section-head">
              <div>
                <p className="kicker">Маркет</p>
                <h2>В каталоге</h2>
              </div>
            </div>
            <div className="list" style={{ marginTop: 16 }}>
              {products.map((product) => (
                <button key={product.id} className="card" onClick={() => go("product", { id: product.id })}>
                  <Cover image={product.image} tone={toneFor(product.category)} kicker={categoryName(product.category)} title={product.name} />
                  <span className="muted">{rub(product.price)}</span>
                </button>
              ))}
              <button className="btn" onClick={() => go("catalog")}>Весь каталог</button>
            </div>
          </div>
        </div>
      </div>
      <Lightbox photo={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function NewsPage() {
  const { state, go } = useStore();
  const items = state.articles.filter((item) => item.status === "published");
  return (
    <div className="page">
      <p className="kicker">Портал</p>
      <h1>Новости и статьи</h1>
      <p className="lead">Публичные материалы. Отложенные и черновики видны только редакции.</p>
      <div className="grid cards">
        {items.map((item) => (
          <button key={item.id} className="card" onClick={() => go("article", { id: item.id })}>
            <Cover image={item.image} tone={item.kind === "news" ? "violet" : "gold"} kicker={item.kind === "news" ? "Новость" : "Статья"} title={item.title} />
            <p>{item.lead}</p>
            <span className="muted">{item.reads} прочтений</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ArticlePage() {
  const { state, user, ui, go, run } = useStore();
  const article = state.articles.find((item) => item.id === ui.params.id);
  const [text, setText] = useState("");
  useEffect(() => {
    if (article?.status === "published") run({ type: "MARK_READ", actorId: user?.id || null, articleId: article.id });
  }, [article?.id]);
  if (!article || (article.status !== "published" && user?.role !== "editor" && user?.role !== "moderator" && user?.role !== "dba")) {
    return <div className="page"><h1>Материал недоступен</h1></div>;
  }
  const products = state.products.filter((item) => article.productIds?.includes(item.id));
  const comments = state.comments.filter((item) => item.articleId === article.id && (item.status === "visible" || user?.role === "editor"));
  return (
    <div className="page">
      <p className="kicker">{article.kind === "news" ? "Новость" : "Статья"} · версия {article.version}</p>
      {article.image && <img className="shot" src={article.image} alt={article.title} style={{ height: 360, marginBottom: 16 }} />}
      <h1>{article.title}</h1>
      <p className="lead">{article.lead}</p>
      <p style={{ maxWidth: "68ch", fontSize: 18, lineHeight: 1.6 }}>{article.body}</p>
      {products.length > 0 && (
        <>
          <h2 style={{ marginTop: 28 }}>Карточки в материале</h2>
          <div className="grid cards">
            {products.map((product) => (
              <button key={product.id} className="card" onClick={() => go("product", { id: product.id })}>
                <Cover image={product.image} tone={toneFor(product.category)} kicker={categoryName(product.category)} title={product.name} />
                <b>{rub(product.price)}</b>
              </button>
            ))}
          </div>
        </>
      )}
      <h2 style={{ marginTop: 28 }}>Комментарии</h2>
      <div className="list">
        {comments.map((comment) => (
          <div key={comment.id} className="panel">
            <b>{comment.authorName}</b> {comment.status !== "visible" && <span className="pill warn">{comment.status}</span>}
            <p>{comment.text}</p>
          </div>
        ))}
        {user && ["reader", "buyer", "editor"].includes(user.role) && (
          <form className="panel" onSubmit={(event) => { event.preventDefault(); run({ type: "POST_COMMENT", articleId: article.id, text }); setText(""); }}>
            <label className="field">Комментарий
              <textarea value={text} onChange={(event) => setText(event.target.value)} />
            </label>
            <button className="btn" style={{ marginTop: 10 }}>Отправить на модерацию</button>
          </form>
        )}
      </div>
    </div>
  );
}

export function GalleryPage() {
  const { state } = useStore();
  const { photos: live, error } = useNasaPhotos(state.nasa?.online);
  const [open, setOpen] = useState(null);
  const photos = state.nasa?.online && live?.length ? live : state.photos;
  return (
    <div className="page">
      <p className="kicker">NASA / ESA</p>
      <h1>Галерея</h1>
      <p className="lead">
        {state.nasa.online
          ? `Кадры запрашиваются у NASA: APOD и библиотека снимков. Последняя запись кэша: ${new Date(state.nasa.lastSync).toLocaleString("ru-RU")}.`
          : "NASA API выключен. Показаны снимки из сохранённого кэша."}
      </p>
      {state.nasa.online && error && <div className="banner">WARN: {error}. Показан сохранённый кэш.</div>}
      {!state.nasa.online && <div className="banner">WARN: внешний API выключен. Кадры ниже — последняя удачная копия.</div>}
      <div className="grid cards">
        {photos.map((photo) => (
          <PhotoCard key={photo.id} photo={photo} onOpen={setOpen} />
        ))}
      </div>
      <Lightbox photo={open} onClose={() => setOpen(null)} />
    </div>
  );
}

export function CalendarPage() {
  const { state, user, run } = useStore();
  const { nasaEvents, nasaNote } = useNasaEvents();
  const sub = state.subscriptions[user?.id] || { news: false, events: false };
  const moon = moonPhase();
  const events = [...state.events, ...nasaEvents];
  const upcoming = nextEvent(events);
  return (
    <div className="page">
      <p className="kicker">Наблюдения</p>
      <h1>Календарь астрособытий</h1>
      <p className="lead">Листайте месяцы стрелками. Нажмите дату — справа откроется событие этого дня. Ближайшие астероиды приходят из NASA/JPL. Сегодня Луна: {moon.name}, освещение около {moon.illumination}%{upcoming ? `. Дальше — ${upcoming.title}, ${upcoming.date}` : ""}.</p>
      {nasaNote && <div className="banner">WARN: {nasaNote}. Показаны события портала.</div>}
      <Calendar events={events} promos={state.promos} />
      {user && ["buyer", "reader"].includes(user.role) && (
        <form className="panel" style={{ marginTop: 16 }} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          run({ type: "SUBSCRIBE", news: data.get("news") === "on", events: data.get("events") === "on" });
        }}>
          <h3>Подписка</h3>
          <label className="check"><input type="checkbox" name="news" defaultChecked={sub.news} /> Новости портала</label>
          <label className="check"><input type="checkbox" name="events" defaultChecked={sub.events} /> Астрособытия</label>
          <button className="btn" style={{ marginTop: 10 }}>Сохранить</button>
        </form>
      )}
    </div>
  );
}

export function CatalogPage() {
  const { state, user, go, run } = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const favorites = new Set((user?.preferences || []).filter((item) => String(item).startsWith("fav:")).map((item) => item.slice(4)));
  const [scheme, setScheme] = useState("all");
  const [aperture, setAperture] = useState("");
  const [size, setSize] = useState("all");
  const [fragile, setFragile] = useState(false);
  const schemes = [...new Set(state.products.map((item) => item.attrs?.scheme).filter(Boolean))];
  const sizes = [...new Set(state.products.map((item) => item.attrs?.size).filter(Boolean))];
  const items = useMemo(() => state.products.filter((product) => {
    if (product.status !== "published") return false;
    if (category !== "all" && product.category !== category) return false;
    if (scheme !== "all" && product.attrs?.scheme !== scheme) return false;
    if (size !== "all" && product.attrs?.size !== size) return false;
    if (fragile && !product.fragile) return false;
    if (aperture && !(Number(product.attrs?.aperture) >= Number(aperture))) return false;
    if (favoritesOnly && !favorites.has(product.id)) return false;
    if (query && !`${product.name} ${product.sku} ${product.description}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  }), [state.products, query, category, scheme, aperture, size, fragile, favoritesOnly, user]);

  return (
    <div className="page">
      <p className="kicker">Маркетплейс</p>
      <h1>Каталог</h1>
      <div className="filters">
        <input placeholder="Поиск" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">Все категории</option>
          <option value="optics">Оптика</option>
          <option value="merch">Мерч</option>
          <option value="accessories">Аксессуары</option>
        </select>
        <select value={scheme} onChange={(event) => setScheme(event.target.value)}>
          <option value="all">Оптическая схема</option>
          {schemes.map((item) => <option key={item}>{item}</option>)}
        </select>
        <input type="number" min="0" placeholder="Апертура от, мм" value={aperture} onChange={(event) => setAperture(event.target.value)} />
        <select value={size} onChange={(event) => setSize(event.target.value)}>
          <option value="all">Размер мерча</option>
          {sizes.map((item) => <option key={item}>{item}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={fragile} onChange={(event) => setFragile(event.target.checked)} /> Только хрупкое</label>
        {user && ["buyer", "reader"].includes(user.role) && (
          <label className="check"><input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)} /> Избранное</label>
        )}
      </div>
      <div className="grid cards">
        {items.map((product) => (
          <div key={product.id} className="card">
            <button className="card" style={{ padding: 0 }} onClick={() => go("product", { id: product.id })}>
              <Cover image={product.image} tone={toneFor(product.category)} kicker={categoryName(product.category)} title={product.name} />
            </button>
            <div className="spread">
              <b>{rub(product.price)}</b>
              <div className="row">
                {user?.role === "buyer" && product.status === "published" && (
                  <button className="btn tiny" onClick={() => run({ type: "ADD_CART", productId: product.id })}>В корзину</button>
                )}
                {user && ["buyer", "reader"].includes(user.role) && (
                  <button className="btn ghost tiny" onClick={() => run({ type: "TOGGLE_FAVORITE", productId: product.id })}>
                    {favorites.has(product.id) ? "В избранном" : "В избранное"}
                  </button>
                )}
              </div>
            </div>
            <span className="muted">В наличии {product.stock - product.reserved} · {product.fragile ? "хрупкое" : "обычная доставка"}</span>
          </div>
        ))}
      </div>
      {items.length === 0 && <p className="muted">Ничего не найдено.</p>}
    </div>
  );
}

export function ProductPage() {
  const { state, user, ui, run, go } = useStore();
  const product = state.products.find((item) => item.id === ui.params.id);
  if (!product) return <div className="page"><h1>Товар не найден</h1></div>;
  const seller = state.sellers.find((item) => item.id === product.sellerId);
  const canBuy = user?.role === "buyer" && product.status === "published";
  return (
    <div className="page">
      <div className="grid two">
        <div className="product-photo">
          {product.image
            ? <img src={product.image} alt={product.name} />
            : <Cover tone={toneFor(product.category)} kicker={product.sku} title={product.name} />}
        </div>
        <div>
          <p className="kicker">{seller?.name} · комиссия {Math.round((seller?.commissionRate || 0) * 100)}%</p>
          <h1>{product.name}</h1>
          <p className="lead">{product.description}</p>
          <p><b style={{ fontSize: 32 }}>{rub(product.price)}</b></p>
          <p className="muted">Доступно {product.stock - product.reserved} из {product.stock}</p>
          {product.category === "merch" ? (
            <p>Размер {product.attrs.size}, материал {product.attrs.material}</p>
          ) : (
            <p>Апертура {product.attrs.aperture} мм · фокус {product.attrs.focal} мм · {product.attrs.scheme}</p>
          )}
          <div className="banner">
            {product.fragile
              ? "Хрупкий товар. В заказе будет отметка: только пункт выдачи, без постамата."
              : "Обычная упаковка."}
            {product.comment ? ` Комментарий продавца: ${product.comment}` : ""}
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn" disabled={!canBuy} onClick={() => run({ type: "ADD_CART", productId: product.id })}>
              {user?.role === "reader" ? "Читатель не покупает" : "В корзину"}
            </button>
            <button
              className="btn ghost"
              disabled={!canBuy}
              onClick={() => {
                const already = (state.carts[user.id] || []).some((line) => line.productId === product.id);
                if (!already) {
                  const result = run({ type: "ADD_CART", productId: product.id });
                  if (!result?.ok) return;
                }
                go("checkout");
              }}
            >
              Купить
            </button>
            {user?.role === "buyer" && <button className="btn ghost" onClick={() => go("cart")}>Корзина</button>}
            {!user && <button className="btn ghost" onClick={() => go("login")}>Войти как покупатель</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function roleHome(role) {
  return {
    dba: "admin",
    moderator: "moderation",
    editor: "editor",
    seller: "seller",
    buyer: "orders",
    reader: "home",
  }[role];
}

export function RoleLabel({ role }) {
  return ROLE_LABEL[role] || role;
}
