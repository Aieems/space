import { useEffect, useState } from "react";
import { useStore } from "../domain/Store";
import { PRODUCT_STATUS, formatWhen, rub } from "../domain/labels";
import { Guard, Pill, SortBar } from "./bits";
import { arranged, byDate, byNumber, byText } from "./sort";

export function ModeratorPage() {
  const { state, user, ui, run } = useStore();
  const [tab, setTab] = useState("products");
  const [productSort, setProductSort] = useState("name");
  const [articleSort, setArticleSort] = useState("title");
  const [commentSort, setCommentSort] = useState("date");
  const waitingProducts = state.products.filter((item) => item.status === "moderation");
  const waitingArticles = state.articles.filter((item) => item.status === "moderation");
  const waitingComments = state.comments.filter((item) => item.status === "pending");
  const products = arranged(
    waitingProducts,
    productSort === "price" ? byNumber((item) => item.price, -1) : productSort === "seller" ? byText((item) => item.sellerId) : byText((item) => item.name),
  );
  const articles = arranged(waitingArticles, articleSort === "kind" ? byText((item) => item.kind) : byText((item) => item.title));
  const comments = arranged(
    waitingComments,
    commentSort === "author" ? byText((item) => item.authorName) : byDate((item) => item.at),
  );
  const queue = [
    ...products.map((item) => ({ entity: "product", id: item.id })),
    ...articles.map((item) => ({ entity: "article", id: item.id })),
  ];

  useEffect(() => {
    if (ui.hotkey?.key === "m" && queue[0]) {
      run({ type: "MODERATE", entity: queue[0].entity, id: queue[0].id, decision: "approve" });
    }
  }, [ui.hotkey]);

  return (
    <Guard allow={["moderator", "dba"]} user={user}>
      <div className="page">
        <p className="kicker">Модерация</p>
        <h1>Заявки</h1>
        <p className="lead">Продавец отправляет карточку, редактор — материал, читатель — комментарий. Одобренное появляется в каталоге и на портале. Отказ возвращает автору с причиной.</p>
        <div className="tabs">
          {[
            ["products", `Товары ${waitingProducts.length}`],
            ["articles", `Материалы ${waitingArticles.length}`],
            ["comments", `Комментарии ${waitingComments.length}`],
          ].map(([id, label]) => (
            <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === "products" && (
          <div className="list">
            <SortBar
              value={productSort}
              onChange={setProductSort}
              options={[
                { id: "name", label: "По названию" },
                { id: "price", label: "Сначала дороже" },
                { id: "seller", label: "По продавцу" },
              ]}
            />
            {products.length === 0 && <p className="muted">Товаров на модерации нет.</p>}
            {products.map((product) => {
              const seller = state.sellers.find((item) => item.id === product.sellerId);
              return (
                <article key={product.id} className={product.image ? "panel mod-card" : "panel"}>
                  {product.image && <img className="mod-photo" src={product.image} alt="" />}
                  <div>
                    <div className="spread">
                      <b>{product.name}</b>
                      <Pill tone="warn">{PRODUCT_STATUS.moderation}</Pill>
                    </div>
                    <p className="muted">{seller?.name || "Продавец не указан"} · {product.sku} · {rub(product.price)} · остаток {product.stock}</p>
                    <p>{product.description}</p>
                    <p className="muted">{product.fragile ? "Хрупкое. " : ""}{product.comment}</p>
                    <Decision
                      onApprove={() => run({ type: "MODERATE", entity: "product", id: product.id, decision: "approve" })}
                      onReject={(reason) => run({ type: "MODERATE", entity: "product", id: product.id, decision: "reject", reason })}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {tab === "articles" && (
          <div className="list">
            <SortBar
              value={articleSort}
              onChange={setArticleSort}
              options={[
                { id: "title", label: "По заголовку" },
                { id: "kind", label: "По типу" },
              ]}
            />
            {articles.length === 0 && <p className="muted">Материалов на модерации нет.</p>}
            {articles.map((article) => (
              <article key={article.id} className="panel">
                <div className="spread">
                  <b>{article.title}</b>
                  <Pill tone="warn">{article.kind === "news" ? "Новость" : "Статья"}</Pill>
                </div>
                <p>{article.lead}</p>
                <p className="muted">{article.body}</p>
                <Decision
                  onApprove={() => run({ type: "MODERATE", entity: "article", id: article.id, decision: "approve" })}
                  onReject={(reason) => run({ type: "MODERATE", entity: "article", id: article.id, decision: "reject", reason })}
                />
              </article>
            ))}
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
              ]}
            />
            {comments.length === 0 && <p className="muted">Комментариев на модерации нет.</p>}
            {comments.map((comment) => {
              const article = state.articles.find((item) => item.id === comment.articleId);
              return (
                <article key={comment.id} className="panel">
                  <div className="spread">
                    <b>{comment.authorName}</b>
                    <Pill tone="warn">На проверке</Pill>
                  </div>
                  <p>{comment.text}</p>
                  <p className="muted">{formatWhen(comment.at)} · к материалу: {article?.title || comment.articleId}</p>
                  <div className="row">
                    <button className="btn" onClick={() => run({ type: "MODERATE_COMMENT", commentId: comment.id, decision: "show" })}>Опубликовать</button>
                    <button className="btn danger" onClick={() => run({ type: "MODERATE_COMMENT", commentId: comment.id, decision: "hide" })}>Скрыть</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </Guard>
  );
}

function Decision({ onApprove, onReject }) {
  const [reason, setReason] = useState("Не хватает характеристик и фото состояния.");
  return (
    <>
      <label className="field">Причина отказа
        <input value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" onClick={onApprove}>Одобрить</button>
        <button className="btn danger" onClick={() => onReject(reason)}>Отклонить</button>
      </div>
    </>
  );
}
