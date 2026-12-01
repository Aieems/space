import { useEffect, useState } from "react";
import { useStore } from "../domain/Store";
import { Guard, Pill, SortBar } from "./bits";
import { arranged, byDate, byNumber, byText } from "./sort";

function articleTime(article) {
  return article.publishAt || article.versions?.[article.versions.length - 1]?.at || "";
}

const blank = {
  kind: "article",
  title: "",
  lead: "",
  body: "",
  publishAt: "",
  productIds: [],
  photoIds: [],
};

export function EditorPage() {
  const { state, user, ui, run, toast } = useStore();
  const [syncing, setSyncing] = useState(false);
  const [tab, setTab] = useState("articles");
  const [draft, setDraft] = useState(blank);
  const [eventDraft, setEventDraft] = useState({ title: "", date: "2026-11-17", category: "метеорный поток", description: "" });
  const [promo, setPromo] = useState({ code: "LUNAR10", percent: 10, minCart: 1500, limit: 30, eventId: "E-ECL", expires: "2026-10-31" });
  const [articleSort, setArticleSort] = useState("date");
  const [photoSort, setPhotoSort] = useState("date");
  const [eventSort, setEventSort] = useState("date");
  const [commentSort, setCommentSort] = useState("date");

  useEffect(() => {
    if (ui.hotkey?.key === "n") {
      setTab("articles");
      setDraft(blank);
    }
  }, [ui.hotkey]);

  const published = state.products.filter((item) => item.status === "published");
  const articleOrder = {
    date: byDate(articleTime),
    title: byText((item) => item.title),
    reads: byNumber((item) => item.reads, -1),
    status: byText((item) => item.status),
  };
  const articles = arranged(state.articles, articleOrder[articleSort] || articleOrder.date);
  const photos = arranged(state.photos, photoSort === "title" ? byText((item) => item.title) : byDate((item) => item.date));
  const events = arranged(state.events, eventSort === "title" ? byText((item) => item.title) : byDate((item) => item.date, eventSort === "date-asc" ? 1 : -1));
  const comments = arranged(
    state.comments,
    commentSort === "author" ? byText((item) => item.authorName) : commentSort === "status" ? byText((item) => item.status) : byDate((item) => item.at),
  );

  return (
    <Guard allow={["editor"]} user={user}>
      <div className="page">
        <p className="kicker">Редакция</p>
        <h1>Материалы портала</h1>
        <div className="tabs">
          {[
            ["articles", "Статьи и новости"],
            ["gallery", "Галерея NASA"],
            ["events", "События"],
            ["comments", "Комментарии"],
            ["promo", "Промо"],
          ].map(([id, label]) => (
            <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === "articles" && (
          <div className="grid two">
            <form className="panel" onSubmit={(event) => event.preventDefault()}>
              <h3>{draft.id ? draft.title : "Новый материал"}</h3>
              <div className="form-grid">
                <label className="field">Тип
                  <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value })}>
                    <option value="article">Статья</option>
                    <option value="news">Новость</option>
                  </select>
                </label>
                <label className="field">Отложенная публикация
                  <input type="datetime-local" value={draft.publishAt ? draft.publishAt.slice(0, 16) : ""} onChange={(event) => setDraft({ ...draft, publishAt: event.target.value ? new Date(event.target.value).toISOString() : "" })} />
                </label>
                <label className="field wide">Заголовок<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
                <label className="field wide">Лид<input value={draft.lead} onChange={(event) => setDraft({ ...draft, lead: event.target.value })} /></label>
                <label className="field wide">Текст<textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} /></label>
              </div>
              <p className="muted">Карточки товаров внутри статьи</p>
              <div className="list">
                {published.map((product) => (
                  <label key={product.id} className="check">
                    <input type="checkbox" checked={draft.productIds.includes(product.id)} onChange={(event) => {
                      const productIds = event.target.checked
                        ? [...draft.productIds, product.id]
                        : draft.productIds.filter((id) => id !== product.id);
                      setDraft({ ...draft, productIds });
                    }} />
                    {product.name}
                  </label>
                ))}
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn ghost" onClick={() => run({ type: "SAVE_ARTICLE", article: draft, mode: "draft" })}>Черновик</button>
                <button className="btn ghost" onClick={() => run({ type: "SAVE_ARTICLE", article: draft, mode: "moderation" })}>На модерацию</button>
                <button className="btn" onClick={() => run({ type: "SAVE_ARTICLE", article: draft, mode: "publish" })}>Опубликовать</button>
              </div>
            </form>
            <div className="list">
              <SortBar
                value={articleSort}
                onChange={setArticleSort}
                options={[
                  { id: "date", label: "Сначала новые" },
                  { id: "title", label: "По заголовку" },
                  { id: "reads", label: "По прочтениям" },
                  { id: "status", label: "По статусу" },
                ]}
              />
              {articles.map((article) => (
                <div key={article.id} className="panel">
                  <div className="spread"><b>{article.title}</b><Pill>{article.status}</Pill></div>
                  <p className="muted">v{article.version} · {article.reads} прочтений · покупок из текста {article.purchases || 0}</p>
                  {article.rejectReason && <p>Причина отказа: {article.rejectReason}</p>}
                  <div className="row">
                    <button className="btn ghost tiny" onClick={() => setDraft(article)}>Править</button>
                    <button className="btn danger tiny" onClick={() => run({ type: "DELETE_ARTICLE", articleId: article.id })}>Удалить с фото</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "gallery" && (
          <div>
            <div className="banner">
              Ключ API скрыт: {state.nasa.keyMask}. Статус: {state.nasa.online ? "онлайн" : "офлайн"}, ошибок кэша: {state.nasa.errorCount}.
            </div>
            <div className="row" style={{ margin: "12px 0" }}>
              <button className="btn danger" onClick={() => run({ type: "NASA_TOGGLE", online: false })}>Отключить NASA API</button>
              <button className="btn" onClick={() => run({ type: "NASA_TOGGLE", online: true })}>Включить API</button>
              <button
                className="btn ghost"
                disabled={syncing}
                onClick={async () => {
                  setSyncing(true);
                  try {
                    const response = await fetch("/api/nasa");
                    const body = await response.json();
                    if (!response.ok || !body.photos?.length) throw new Error(body.message || "NASA не ответил");
                    run({ type: "NASA_SYNC", photos: body.photos });
                  } catch (error) {
                    toast(error.message || "NASA не ответил", "bad");
                  } finally {
                    setSyncing(false);
                  }
                }}
              >
                {syncing ? "Запрос к NASA…" : "Синхронизировать кэш"}
              </button>
            </div>
            <SortBar
              value={photoSort}
              onChange={setPhotoSort}
              options={[
                { id: "date", label: "Сначала новые снимки" },
                { id: "title", label: "По названию" },
              ]}
            />
            <div className="grid cards">
              {photos.map((photo) => (
                <article key={photo.id} className="card">
                  {photo.image && <img className="shot" src={photo.image} alt={photo.title} />}
                  <b>{photo.title}</b>
                  <span className="muted">{photo.date} · {photo.source}</span>
                  <p>{photo.description}</p>
                </article>
              ))}
            </div>
          </div>
        )}

        {tab === "events" && (
          <div className="grid two">
            <form className="panel" onSubmit={(event) => { event.preventDefault(); run({ type: "SAVE_EVENT", event: eventDraft }); }}>
              <label className="field">Дата<input type="date" value={eventDraft.date} onChange={(event) => setEventDraft({ ...eventDraft, date: event.target.value })} /></label>
              <label className="field">Название<input value={eventDraft.title} onChange={(event) => setEventDraft({ ...eventDraft, title: event.target.value })} /></label>
              <label className="field">Категория<input value={eventDraft.category} onChange={(event) => setEventDraft({ ...eventDraft, category: event.target.value })} /></label>
              <label className="field">Описание<textarea value={eventDraft.description} onChange={(event) => setEventDraft({ ...eventDraft, description: event.target.value })} /></label>
              <button className="btn">Добавить событие</button>
            </form>
            <div className="list">
              <SortBar
                value={eventSort}
                onChange={setEventSort}
                options={[
                  { id: "date", label: "Сначала поздние" },
                  { id: "date-asc", label: "Сначала ранние" },
                  { id: "title", label: "По названию" },
                ]}
              />
              {events.map((event) => <div key={event.id} className="panel"><b>{event.date}</b> {event.title}<p className="muted">{event.category}</p></div>)}
            </div>
          </div>
        )}

        {tab === "comments" && (
          <div className="list">
            <SortBar
              value={commentSort}
              onChange={setCommentSort}
              options={[
                { id: "date", label: "Сначала новые" },
                { id: "author", label: "По автору" },
                { id: "status", label: "По статусу" },
              ]}
            />
            {comments.map((comment) => (
              <div key={comment.id} className="panel spread">
                <div>
                  <b>{comment.authorName}</b> <Pill>{comment.status}</Pill>
                  <p>{comment.text}</p>
                </div>
                <div className="row">
                  <button className="btn tiny" onClick={() => run({ type: "MODERATE_COMMENT", commentId: comment.id, decision: "show" })}>Показать</button>
                  <button className="btn ghost tiny" onClick={() => run({ type: "MODERATE_COMMENT", commentId: comment.id, decision: "hide" })}>Скрыть</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "promo" && (
          <form className="panel" onSubmit={(event) => { event.preventDefault(); run({ type: "SAVE_PROMO", promo }); }}>
            <div className="form-grid">
              <label className="field">Код<input value={promo.code} onChange={(event) => setPromo({ ...promo, code: event.target.value })} /></label>
              <label className="field">Скидка %<input type="number" value={promo.percent} onChange={(event) => setPromo({ ...promo, percent: Number(event.target.value) })} /></label>
              <label className="field">Мин. корзина<input type="number" value={promo.minCart} onChange={(event) => setPromo({ ...promo, minCart: Number(event.target.value) })} /></label>
              <label className="field">Лимит<input type="number" value={promo.limit} onChange={(event) => setPromo({ ...promo, limit: Number(event.target.value) })} /></label>
              <label className="field">Событие
                <select value={promo.eventId} onChange={(event) => setPromo({ ...promo, eventId: event.target.value })}>
                  {state.events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              </label>
              <label className="field">Действует до<input type="date" value={promo.expires} onChange={(event) => setPromo({ ...promo, expires: event.target.value })} /></label>
            </div>
            <button className="btn" style={{ marginTop: 12 }}>Создать правило</button>
            <div className="list" style={{ marginTop: 16 }}>
              {state.promos.map((item) => <div key={item.code}>{item.code} · {item.percent}% · {item.used}/{item.limit}</div>)}
            </div>
          </form>
        )}
      </div>
    </Guard>
  );
}
