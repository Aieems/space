import { useEffect, useState } from "react";
import { arranged, byDate, byNumber, byText } from "./sort";
import { useStore } from "../domain/Store";
import { ORDER_STATUS, RETURN_STATUS, maskPhone, rub } from "../domain/labels";
import { Guard, Pill, SortBar } from "./bits";

function linesOf(order) {
  return order.suborders.flatMap((sub) => sub.items.map((item) => ({ ...item, sellerId: sub.sellerId, subStatus: sub.status })));
}

export function CartPage() {
  const { state, user, run, go } = useStore();
  const cart = state.carts[user?.id] || [];
  const rows = cart.map((line) => ({ ...line, product: state.products.find((item) => item.id === line.productId) })).filter((line) => line.product);
  const total = rows.reduce((sum, line) => sum + line.product.price * line.qty, 0);
  return (
    <Guard allow={["buyer"]} user={user}>
      <div className="page">
        <p className="kicker">Покупатель</p>
        <h1>Корзина</h1>
        {rows.length === 0 && <p className="muted">Корзина пуста. Добавьте товар из каталога.</p>}
        <div className="list">
          {rows.map((line) => (
            <div key={line.productId} className="panel spread">
              <div className="row">
                {line.product.image && <img src={line.product.image} alt="" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 10 }} />}
                <div>
                  <b>{line.product.name}</b>
                  <p className="muted">{rub(line.product.price)} · {line.product.fragile ? "хрупкое" : "обычное"}</p>
                </div>
              </div>
              <div className="row">
                <button className="btn ghost tiny" onClick={() => run({ type: "SET_QTY", productId: line.productId, qty: line.qty - 1 })}>−</button>
                <span>{line.qty}</span>
                <button className="btn ghost tiny" onClick={() => run({ type: "SET_QTY", productId: line.productId, qty: line.qty + 1 })}>+</button>
                <button className="btn danger tiny" onClick={() => run({ type: "SET_QTY", productId: line.productId, qty: 0 })}>Удалить</button>
              </div>
            </div>
          ))}
        </div>
        {rows.length > 0 && (
          <div className="spread" style={{ marginTop: 16 }}>
            <b>Итого {rub(total)}</b>
            <div className="row">
              <button className="btn ghost" onClick={() => run({ type: "CLEAR_CART" })}>Очистить корзину</button>
              <button className="btn" onClick={() => go("checkout")}>Купить</button>
            </div>
          </div>
        )}
      </div>
    </Guard>
  );
}

export function CheckoutPage() {
  const { state, user, run, go, ui } = useStore();
  const cart = state.carts[user?.id] || [];
  const rows = cart.map((line) => ({ ...line, product: state.products.find((item) => item.id === line.productId) })).filter((row) => row.product);
  const subtotal = rows.reduce((sum, row) => sum + row.product.price * row.qty, 0);
  const [address, setAddress] = useState(user ? `${user.city}, пункт выдачи АстроХаб` : "");
  const [coupon, setCoupon] = useState("");
  const fragile = rows.some((row) => row.product.fragile);

  const pay = (hack = false) => {
    const result = run({
      type: "CHECKOUT",
      couponCode: coupon,
      address,
      clientPriceHack: hack,
    });
    if (result.ok) go("orders", { id: result.orderId });
  };

  useEffect(() => {
    if (ui.hotkey?.key === "p") pay(false);
  }, [ui.hotkey]);

  return (
    <Guard allow={["buyer"]} user={user}>
      <div className="page">
        <p className="kicker">Учебная оплата</p>
        <h1>Купить</h1>
        <p className="lead">Деньги не списываются. Карта ниже учебная, заказ записывается в историю покупок.</p>
        <div className="grid two">
          <div className="panel">
            <label className="field">Адрес получения
              <input value={address} onChange={(event) => setAddress(event.target.value)} />
            </label>
            <label className="field" style={{ marginTop: 10 }}>Купон
              <input value={coupon} onChange={(event) => setCoupon(event.target.value)} />
            </label>
            <p className="muted">PERSEID20 — 20% от 5 000 ₽, один раз на аккаунт, лимит 100.</p>
            <label className="field" style={{ marginTop: 10 }}>Учебная карта
              <input value="4242 4242 4242 4242" readOnly />
            </label>
            <div className="banner">Сервер сам берёт цену из каталога. Учебный платёж помечает заказ как оплаченный.</div>
            {fragile && <div className="banner">В корзине есть хрупкие позиции. Получение — только в пункте выдачи.</div>}
            {rows.length === 0 && <p className="muted">Корзина пуста.</p>}
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn" disabled={!rows.length} onClick={() => pay(false)}>Купить · {rub(subtotal)}</button>
              <button className="btn ghost" onClick={() => go("cart")}>Вернуться в корзину</button>
            </div>
          </div>
          <div className="list">
            {rows.map((row) => (
              <div key={row.productId} className="panel">
                <b>{row.product.name}</b>
                <p className="muted">{row.qty} × {rub(row.product.price)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Guard>
  );
}

export function OrdersPage() {
  const { state, user, ui, run, go } = useStore();
  const [query, setQuery] = useState("");
  const [returnFor, setReturnFor] = useState(null);
  const [orderSort, setOrderSort] = useState("date");
  const mine = user?.role === "buyer" ? state.orders.filter((order) => order.buyerId === user.id) : [];
  const found = mine.filter((order) => `${order.id} ${order.status}`.toLowerCase().includes(query.toLowerCase()));
  const shown = arranged(
    found,
    orderSort === "sum"
      ? byNumber((order) => order.payment?.amount, -1)
      : orderSort === "status"
        ? byText((order) => order.status)
        : byDate((order) => order.createdAt, orderSort === "date-asc" ? 1 : -1),
  );
  const focus = shown.find((order) => order.id === ui.params.id) || shown[0];

  useEffect(() => {
    if (ui.hotkey?.key === "/") document.getElementById("order-search")?.focus();
    if (ui.hotkey?.key === "r" && focus) setReturnFor(focus.id);
  }, [ui.hotkey]);

  return (
    <Guard allow={["buyer"]} user={user}>
      <div className="page">
        <p className="kicker">Кабинет покупателя</p>
        <h1>История покупок</h1>
        <input id="order-search" placeholder="Поиск по номеру, клавиша /" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div style={{ marginTop: 14 }}>
          <SortBar
            value={orderSort}
            onChange={setOrderSort}
            options={[
              { id: "date", label: "Сначала новые" },
              { id: "date-asc", label: "Сначала старые" },
              { id: "sum", label: "По сумме" },
              { id: "status", label: "По статусу" },
            ]}
          />
        </div>
        <div className="list">
          {shown.map((order) => (
            <article key={order.id} className="panel">
              <div className="spread">
                <b>{order.id}</b>
                <Pill tone={order.status === "fulfilled" ? "ok" : order.status === "cancelled" ? "bad" : "hot"}>{ORDER_STATUS[order.status]}</Pill>
              </div>
              <p className="muted">{new Date(order.createdAt).toLocaleString("ru-RU")} · {rub(order.payment.amount)} · {order.payment.method === "учебная" ? "учебная оплата" : order.payment.status}</p>
              {order.coupon && <p>Купон {order.coupon}, скидка {rub(order.discount)}</p>}
              {linesOf(order).some((item) => item.fragile) && <div className="banner">Хрупкие позиции: получите заказ в пункте выдачи.</div>}
              {order.suborders.map((sub) => {
                const seller = state.sellers.find((item) => item.id === sub.sellerId);
                return (
                  <div key={sub.sellerId} style={{ marginTop: 8 }}>
                    <b>{seller?.name}</b> · {ORDER_STATUS[sub.status] || sub.status}
                    {sub.items.map((item) => (
                      <div key={item.productId} className="spread">
                        <span>{item.name} × {item.qty}</span>
                        <span>{rub(item.price * item.qty)} · комиссия {Math.round(item.commissionRate * 100)}%</span>
                      </div>
                    ))}
                  </div>
                );
              })}
              <div className="row" style={{ marginTop: 10 }}>
                {order.status === "paid" && <button className="btn ghost" onClick={() => run({ type: "CANCEL_ORDER", orderId: order.id })}>Отменить</button>}
                {["paid", "fulfilled"].includes(order.status) && <button className="btn ghost" onClick={() => setReturnFor(order.id)}>Возврат · R</button>}
              </div>
              {returnFor === order.id && (
                <ReturnForm order={order} onClose={() => setReturnFor(null)} />
              )}
            </article>
          ))}
        </div>
        <button className="btn ghost" style={{ marginTop: 16 }} onClick={() => go("profile")}>Профиль и журнал наблюдений</button>
      </div>
    </Guard>
  );
}

function ReturnForm({ order, onClose }) {
  const { run } = useStore();
  const items = linesOf(order);
  const [productId, setProductId] = useState(items[0]?.productId || "");
  const [reason, setReason] = useState("Брак линзы");
  const [comment, setComment] = useState("");
  return (
    <form className="panel" style={{ marginTop: 10 }} onSubmit={(event) => {
      event.preventDefault();
      const result = run({ type: "CREATE_RETURN", orderId: order.id, productId, reason, comment });
      if (result.ok) onClose();
    }}>
      <label className="field">Позиция
        <select value={productId} onChange={(event) => setProductId(event.target.value)}>
          {items.map((item) => <option key={item.productId} value={item.productId}>{item.name}</option>)}
        </select>
      </label>
      <label className="field">Причина
        <input value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <label className="field">Комментарий
        <textarea value={comment} onChange={(event) => setComment(event.target.value)} />
      </label>
      <button className="btn">Подать заявку</button>
    </form>
  );
}

export function ProfilePage() {
  const { state, user, run } = useStore();
  const sub = state.subscriptions[user?.id] || { news: false, events: false };
  const notes = state.observations[user?.id] || [];
  const [text, setText] = useState("");
  const [date, setDate] = useState("2026-10-09");
  const tickets = state.returns.filter((item) => item.buyerId === user?.id);
  return (
    <Guard allow={["buyer", "reader"]} user={user}>
      <div className="page">
        <p className="kicker">{user?.role === "reader" ? "Читатель" : "Покупатель"}</p>
        <h1>{user?.name}</h1>
        <div className="grid two">
          <div className="panel">
            <h3>Профиль</h3>
            <p>{user?.email}</p>
            <p>Телефон {maskPhone(user?.phone)}</p>
            <p>{user?.city}</p>
            {user?.preferences?.length > 0 && <p>Интересы: {user.preferences.join(", ")}</p>}
            <form onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); run({ type: "SUBSCRIBE", news: data.get("news") === "on", events: data.get("events") === "on" }); }}>
              <label className="check"><input name="news" type="checkbox" defaultChecked={sub.news} /> Новости</label>
              <label className="check"><input name="events" type="checkbox" defaultChecked={sub.events} /> События</label>
              <button className="btn ghost" style={{ marginTop: 8 }}>Сохранить подписку</button>
            </form>
          </div>
          {user?.role === "buyer" && (
            <div className="panel">
              <h3>Журнал наблюдений</h3>
              <form onSubmit={(event) => { event.preventDefault(); run({ type: "ADD_OBSERVATION", text, date }); setText(""); }}>
                <label className="field">Дата<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
                <label className="field">Что видели<textarea value={text} onChange={(event) => setText(event.target.value)} /></label>
                <button className="btn" style={{ marginTop: 8 }}>Записать</button>
              </form>
              <div className="list" style={{ marginTop: 12 }}>
                {notes.map((note) => <div key={note.id}><b>{note.date}</b><p>{note.text}</p></div>)}
              </div>
            </div>
          )}
        </div>
        {user?.role === "buyer" && (
          <>
            <h2>Возвраты</h2>
            {tickets.length === 0 && <p className="muted">Заявок нет.</p>}
            {tickets.map((ticket) => (
              <div key={ticket.id} className="panel">
                <b>{ticket.id}</b> <Pill>{RETURN_STATUS[ticket.status]}</Pill>
                <p>{ticket.name} · {ticket.reason}</p>
                {ticket.compensation > 0 && <p>Компенсация {rub(ticket.compensation)}</p>}
              </div>
            ))}
          </>
        )}
      </div>
    </Guard>
  );
}
