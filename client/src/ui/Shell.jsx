import { useEffect, useMemo, useState } from "react";
import { useStore } from "../domain/Store";
import { LoginPage } from "./LoginPage";
import { AdminPage } from "./AdminPage";
import { ModeratorPage } from "./ModeratorPage";
import { EditorPage } from "./EditorPage";
import { SellerPage } from "./SellerPage";
import { ReportsPage } from "./ReportsPage";
import { CartPage, CheckoutPage, OrdersPage, ProfilePage } from "./Commerce";
import {
  ArticlePage,
  CalendarPage,
  CatalogPage,
  GalleryPage,
  Home,
  NewsPage,
  ProductPage,
} from "./Portal";

const VIEWS = {
  home: Home,
  news: NewsPage,
  article: ArticlePage,
  gallery: GalleryPage,
  calendar: CalendarPage,
  catalog: CatalogPage,
  product: ProductPage,
  login: LoginPage,
  cart: CartPage,
  checkout: CheckoutPage,
  orders: OrdersPage,
  profile: ProfilePage,
  seller: SellerPage,
  editor: EditorPage,
  moderation: ModeratorPage,
  admin: AdminPage,
  reports: ReportsPage,
};

function linksFor(user) {
  const common = [
    ["home", "Портал"],
    ["news", "Новости"],
    ["gallery", "Галерея"],
    ["calendar", "События"],
    ["catalog", "Каталог"],
  ];
  if (!user) return [...common, ["login", "Войти"]];
  if (user.role === "reader") return [...common, ["profile", "Профиль"]];
  if (user.role === "buyer") return [...common, ["orders", "История покупок"], ["profile", "Профиль"]];
  if (user.role === "seller") return [...common, ["seller", "Кабинет"]];
  if (user.role === "editor") return [...common, ["editor", "Редакция"], ["reports", "Отчёты"]];
  if (user.role === "moderator") return [...common, ["moderation", "Модерация"]];
  return [...common, ["admin", "База"], ["moderation", "Модерация"], ["reports", "Отчёты"]];
}

export function Shell() {
  const { state, user, ui, toasts, go, setUi, logout, toggleTheme } = useStore();
  const [solid, setSolid] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [query, setQuery] = useState("");
  const View = VIEWS[ui.view] || Home;
  const cartCount = user ? (state.carts[user.id] || []).reduce((sum, line) => sum + line.qty, 0) : 0;
  const notes = user ? state.notifications.filter((item) => item.userId === user.id && !item.read) : [];

  useEffect(() => {
    const onScroll = () => setSolid(ui.view !== "home" || window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [ui.view]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [ui.view, ui.params?.id]);

  useEffect(() => {
    const onKey = (event) => {
      const tag = event.target?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable;
      const key = event.key.toLowerCase();
      const ctrl = event.ctrlKey || event.metaKey;

      if (event.key === "Escape") {
        setUi((prev) => ({ ...prev, searchOpen: false, helpOpen: false }));
        setAccountOpen(false);
        return;
      }
      if (ctrl && key === "k") {
        event.preventDefault();
        setQuery("");
        setUi((prev) => ({ ...prev, searchOpen: true, helpOpen: false }));
        setAccountOpen(false);
        return;
      }
      if (typing) return;
      if (event.key === "?" || (event.shiftKey && event.key === "/")) {
        event.preventDefault();
        setUi((prev) => ({ ...prev, helpOpen: !prev.helpOpen, searchOpen: false }));
        return;
      }
      if (key === "t" && !ctrl && !event.altKey) {
        toggleTheme();
        return;
      }
      const pulse = (view, name) => {
        if (name === "/" || ctrl) event.preventDefault();
        setUi((prev) => ({
          ...prev,
          view,
          params: prev.view === view ? prev.params : {},
          hotkey: { key: name, at: Date.now() },
          searchOpen: false,
          helpOpen: false,
        }));
        window.setTimeout(() => setUi((prev) => ({ ...prev, hotkey: null })), 80);
      };
      const role = user?.role;
      if (ctrl && key === "n") {
        if (role === "editor") pulse("editor", "n");
        if (role === "seller") pulse("seller", "n");
        return;
      }
      if (ctrl && key === "e") {
        if (role === "seller") pulse("seller", "e");
        return;
      }
      if (ctrl || event.altKey) return;
      if (key === "b" && role === "dba") pulse("admin", "b");
      if (key === "v" && role === "dba") pulse("admin", "v");
      if (key === "l" && role === "dba") pulse("admin", "l");
      if (key === "m" && role === "seller") pulse("seller", "m");
      if (key === "m" && (role === "moderator" || role === "dba")) pulse("moderation", "m");
      if (key === "p" && role === "buyer") pulse("checkout", "p");
      if (key === "s" && role === "seller") pulse("seller", "s");
      if (key === "/" && role === "buyer") pulse("orders", "/");
      if (key === "r" && role === "buyer") pulse("orders", "r");
      if (key === "d" && role === "seller") pulse("seller", "d");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setUi, toggleTheme, user]);

  const hits = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const match = (text) => !needle || text.toLowerCase().includes(needle);
    const staff = ["editor", "moderator", "dba"].includes(user?.role);
    const articles = state.articles
      .filter((item) => (item.status === "published" || staff) && match(`${item.title} ${item.lead}`))
      .slice(0, 5)
      .map((item) => ({ id: item.id, kind: item.kind === "news" ? "Новость" : "Статья", title: item.title, view: "article", params: { id: item.id } }));
    const products = state.products
      .filter((item) => {
        const own = user?.role === "seller" && item.sellerId === user.sellerId;
        const visible = item.status === "published" || own || staff || user?.role === "moderator";
        return visible && match(`${item.name} ${item.sku}`);
      })
      .slice(0, 5)
      .map((item) => ({ id: item.id, kind: "Товар", title: item.name, view: "product", params: { id: item.id } }));
    const events = state.events
      .filter((item) => match(`${item.title} ${item.date}`))
      .slice(0, 4)
      .map((item) => ({ id: item.id, kind: "Событие", title: item.title, view: "calendar", params: {} }));
    const orders =
      user?.role === "buyer"
        ? state.orders
            .filter((item) => item.buyerId === user.id && match(item.id))
            .slice(0, 4)
            .map((item) => ({ id: item.id, kind: "Заказ", title: item.id, view: "orders", params: { id: item.id } }))
        : [];
    return [...articles, ...products, ...events, ...orders];
  }, [query, state, user]);

  return (
    <>
      <header className={`nav ${solid ? "solid" : ""}`}>
        <button className="brand" onClick={() => go("home")}>
          <strong className="brand-name">АстроХаб</strong>
          <span>медиа и маркет</span>
        </button>
        <nav className="nav-links">
          {linksFor(user).map(([view, label]) => (
            <button key={view} className={`nav-link ${ui.view === view ? "active" : ""}`} onClick={() => go(view)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="nav-tools">
          {user?.role === "buyer" && (
            <button className="icon-btn" onClick={() => go("cart")}>
              Корзина
              {cartCount > 0 && <span className="badge">{cartCount}</span>}
            </button>
          )}
          {notes.length > 0 && (
            <button className="icon-btn" onClick={() => go("admin", { tab: "logs" })}>
              Сигналы
              <span className="badge">{notes.length}</span>
            </button>
          )}
          <div className="role-menu">
            {user ? (
              <>
                <button className="role-chip" title={user.email} onClick={() => setAccountOpen((open) => !open)}>
                  {user.name}
                </button>
                {accountOpen && (
                  <div className="role-pop">
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        logout();
                      }}
                    >
                      <b>Выйти</b>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <button className="role-chip" onClick={() => go("login")}>Войти</button>
            )}
          </div>
          <button className="icon-btn" onClick={toggleTheme} title="Тема, клавиша T">
            {ui.theme === "astro" ? "Ночь" : "День"}
          </button>
          <button className="icon-btn" onClick={() => setUi((prev) => ({ ...prev, helpOpen: true, searchOpen: false }))}>
            ?
          </button>
        </div>
      </header>

      <View />

      <footer className="footer">
        <div className="page" style={{ padding: "0 0 8px" }}>
          АстроХаб. Поиск Ctrl+K, тема T, справка ?.
        </div>
      </footer>

      {ui.searchOpen && (
        <div className="modal-back" onClick={() => setUi((prev) => ({ ...prev, searchOpen: false }))}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <p className="kicker">Поиск</p>
            <label className="field">
              Материалы, товары, события
              <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="телескоп, Персеиды, AH-1008" />
            </label>
            <div style={{ marginTop: 12 }}>
              {hits.map((hit) => (
                <button
                  key={`${hit.view}${hit.id}`}
                  className="search-hit"
                  onClick={() => go(hit.view, hit.params)}
                >
                  <span className="muted">{hit.kind}</span>
                  <div>{hit.title}</div>
                </button>
              ))}
              {hits.length === 0 && <p className="muted">Ничего не найдено.</p>}
            </div>
          </div>
        </div>
      )}

      {ui.helpOpen && (
        <div className="modal-back" onClick={() => setUi((prev) => ({ ...prev, helpOpen: false }))}>
          <div className="modal help" onClick={(event) => event.stopPropagation()}>
            <p className="kicker">Клавиши</p>
            <h2>Справка</h2>
            <p><kbd>Ctrl</kbd>+<kbd>K</kbd> поиск · <kbd>T</kbd> тема «Астро» / день · <kbd>?</kbd> эта справка</p>
            <p><kbd>Ctrl</kbd>+<kbd>N</kbd> новая карточка или статья · <kbd>M</kbd> на модерацию или одобрить · <kbd>Ctrl</kbd>+<kbd>E</kbd> экспорт CSV</p>
            <p><kbd>P</kbd> провести оплату · <kbd>S</kbd> отметить заказ выполненным · <kbd>/</kbd> поиск по заказам</p>
            <p><kbd>R</kbd> заявка на возврат · <kbd>D</kbd> решение по спору</p>
            <p><kbd>B</kbd> создать backup выбранного типа · <kbd>V</kbd> выбрать копию · <kbd>L</kbd> журнал операций</p>
            <p className="muted">Однобуквенные команды не срабатывают, пока курсор в поле ввода.</p>
          </div>
        </div>
      )}

      <div className="toast-wrap">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.tone === "bad" ? "bad" : toast.tone === "ok" ? "ok" : ""}`}>
            {toast.message}
          </div>
        ))}
      </div>
    </>
  );
}
