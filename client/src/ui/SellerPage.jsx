import { useEffect, useMemo, useState } from "react";
import { useStore } from "../domain/Store";
import { CSV_SAMPLE, previewCatalogCsv } from "../domain/engine";
import { ORDER_STATUS, PRODUCT_STATUS, RETURN_STATUS, rub } from "../domain/labels";
import { downloadCsv, printAct } from "./download";
import { Guard, Pill, SortBar } from "./bits";
import { arranged, byDate, byNumber, byText } from "./sort";

const emptyProduct = {
  name: "",
  sku: "",
  category: "optics",
  price: 10000,
  stock: 1,
  fragile: true,
  comment: "",
  description: "",
  attrs: { aperture: 100, focal: 500, scheme: "Ньютон", size: "M", material: "хлопок" },
};

const CSV_COLUMNS = ["sku", "name", "category", "price", "stock", "fragile", "comment", "aperture", "focal", "scheme", "size", "material"];

function ImportPanel({ csv, setCsv, products, onSave }) {
  const preview = useMemo(() => previewCatalogCsv(csv, products), [csv, products]);
  return (
    <div className="panel">
      <h3>Импорт каталога</h3>
      <p className="muted">Каждая строка — отдельная карточка. Колонки не склеиваются: таблица ниже читает тот же файл.</p>
      <label className="field">CSV
        <textarea className="csv-box" value={csv} onChange={(event) => setCsv(event.target.value)} spellCheck={false} />
      </label>
      <div className="import-bar">
        <p>Строк: {preview.rows.length}. Ошибок: {preview.errors.length}.</p>
        <button className="btn" onClick={onSave}>Записать</button>
      </div>
      {preview.errors.map((error) => (
        <p key={`${error.line}${error.message}`} className="pill bad">Строка {error.line}: {error.message}</p>
      ))}
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead>
            <tr>{CSV_COLUMNS.map((column) => <th key={column}>{column}</th>)}</tr>
          </thead>
          <tbody>
            {preview.rows.map((row, index) => (
              <tr key={`${row.sku}-${index}`}>
                {CSV_COLUMNS.map((column) => <td key={column}>{row[column]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {preview.errors.length === 0 && preview.rows.length > 0 && (
        <p className="muted">Файл можно записать. При ошибке не сохранится ни одна строка, карточки станут черновиками этого продавца.</p>
      )}
    </div>
  );
}

export function SellerPage() {
  const { state, user, ui, run } = useStore();
  const [tab, setTab] = useState(ui.params.tab || "goods");
  const [draft, setDraft] = useState(emptyProduct);
  const [csv, setCsv] = useState(CSV_SAMPLE);
  const [preview, setPreview] = useState(null);
  const [decision, setDecision] = useState({});
  const [goodsSort, setGoodsSort] = useState("name");
  const [orderSort, setOrderSort] = useState("date");
  const [returnSort, setReturnSort] = useState("date");
  const [payoutSort, setPayoutSort] = useState("period");
  const sellerId = user?.sellerId;
  const ownProducts = state.products.filter((item) => item.sellerId === sellerId);
  const ownOrders = state.orders.filter((order) => order.suborders.some((sub) => sub.sellerId === sellerId));
  const ownTickets = state.returns.filter((item) => item.sellerId === sellerId);
  const ownPayouts = state.payouts.filter((item) => item.sellerId === sellerId);
  const sellerSum = (order) => order.suborders
    .filter((sub) => sub.sellerId === sellerId)
    .flatMap((sub) => sub.items)
    .reduce((sum, item) => sum + item.price * item.qty, 0);
  const productOrder = {
    name: byText((item) => item.name),
    price: byNumber((item) => item.price, -1),
    "price-asc": byNumber((item) => item.price, 1),
    stock: byNumber((item) => item.stock - item.reserved, -1),
    status: byText((item) => item.status),
  };
  const products = arranged(ownProducts, productOrder[goodsSort] || productOrder.name);
  const orders = arranged(ownOrders, orderSort === "sum" ? byNumber(sellerSum, -1) : orderSort === "status" ? byText((item) => item.status) : byDate((item) => item.createdAt, orderSort === "date-asc" ? 1 : -1));
  const tickets = arranged(ownTickets, returnSort === "status" ? byText((item) => item.status) : byDate((item) => item.at));
  const payouts = arranged(
    ownPayouts,
    payoutSort === "net"
      ? byNumber((item) => item.net, -1)
      : (left, right) => String(right.period).localeCompare(String(left.period)),
  );

  useEffect(() => {
    if (!ui.hotkey) return;
    if (ui.hotkey.key === "n") {
      setTab("goods");
      setDraft(emptyProduct);
    }
    if (ui.hotkey.key === "e") {
      downloadCsv(`catalog-${sellerId}.csv`, [
        ["sku", "name", "price", "stock", "status"],
        ...products.map((item) => [item.sku, item.name, item.price, item.stock, item.status]),
      ]);
    }
    if (ui.hotkey.key === "m") {
      const waiting = products.find((item) => item.status === "draft");
      if (waiting) run({ type: "SUBMIT_PRODUCT", productId: waiting.id });
    }
    if (ui.hotkey.key === "s") {
      const order = orders.find((item) => item.status === "paid" && item.suborders.some((sub) => sub.sellerId === sellerId && sub.status !== "fulfilled"));
      if (order) run({ type: "FULFILL", orderId: order.id });
    }
    if (ui.hotkey.key === "d") setTab("returns");
  }, [ui.hotkey]);

  const patch = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }));
  const patchAttr = (key, value) => setDraft((prev) => ({ ...prev, attrs: { ...prev.attrs, [key]: value } }));

  return (
    <Guard allow={["seller"]} user={user}>
      <div className="page">
        <p className="kicker">{state.sellers.find((item) => item.id === sellerId)?.name}</p>
        <h1>Кабинет продавца</h1>
        <div className="tabs">
          {[
            ["goods", "Товары"],
            ["orders", "Заказы"],
            ["returns", "Возвраты"],
            ["finance", "Финансы"],
            ["import", "Импорт CSV"],
          ].map(([id, label]) => (
            <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === "goods" && (
          <div className="grid two">
            <form className="panel" onSubmit={(event) => {
              event.preventDefault();
              run({ type: "SAVE_PRODUCT", product: draft });
              setDraft(emptyProduct);
            }}>
              <h3>{draft.id ? `Версия карточки ${draft.sku}` : "Новая карточка"}</h3>
              <div className="form-grid">
                <label className="field">Название<input value={draft.name} onChange={(event) => patch("name", event.target.value)} /></label>
                <label className="field">SKU<input value={draft.sku} onChange={(event) => patch("sku", event.target.value)} /></label>
                <label className="field">Категория
                  <select value={draft.category} onChange={(event) => patch("category", event.target.value)}>
                    <option value="optics">Оптика</option>
                    <option value="merch">Мерч</option>
                    <option value="accessories">Аксессуары</option>
                  </select>
                </label>
                <label className="field">Цена<input type="number" value={draft.price} onChange={(event) => patch("price", event.target.value)} /></label>
                <label className="field">Остаток<input type="number" value={draft.stock} onChange={(event) => patch("stock", event.target.value)} /></label>
                <label className="check"><input type="checkbox" checked={draft.fragile} onChange={(event) => patch("fragile", event.target.checked)} /> Хрупкий товар</label>
                {draft.category === "merch" ? (
                  <>
                    <label className="field">Размер<input value={draft.attrs.size} onChange={(event) => patchAttr("size", event.target.value)} /></label>
                    <label className="field">Материал<input value={draft.attrs.material} onChange={(event) => patchAttr("material", event.target.value)} /></label>
                  </>
                ) : (
                  <>
                    <label className="field">Апертура, мм<input type="number" value={draft.attrs.aperture} onChange={(event) => patchAttr("aperture", Number(event.target.value))} /></label>
                    <label className="field">Фокус, мм<input type="number" value={draft.attrs.focal} onChange={(event) => patchAttr("focal", Number(event.target.value))} /></label>
                    <label className="field wide">Схема<input value={draft.attrs.scheme} onChange={(event) => patchAttr("scheme", event.target.value)} /></label>
                  </>
                )}
                <label className="field wide">Комментарий к состоянию<textarea value={draft.comment} onChange={(event) => patch("comment", event.target.value)} /></label>
                <label className="field wide">Описание<textarea value={draft.description} onChange={(event) => patch("description", event.target.value)} /></label>
              </div>
              <button className="btn" style={{ marginTop: 12 }}>Сохранить черновик</button>
            </form>
            <div className="list">
              <SortBar
                value={goodsSort}
                onChange={setGoodsSort}
                options={[
                  { id: "name", label: "По названию" },
                  { id: "price", label: "Сначала дороже" },
                  { id: "price-asc", label: "Сначала дешевле" },
                  { id: "stock", label: "По остатку" },
                  { id: "status", label: "По статусу" },
                ]}
              />
              {products.map((product) => (
                <div key={product.id} className="panel">
                  <div className="spread">
                    <b>{product.name}</b>
                    <Pill tone={product.status === "published" ? "ok" : product.status === "moderation" ? "warn" : ""}>{PRODUCT_STATUS[product.status]}</Pill>
                  </div>
                  <p className="muted">{product.sku} · {rub(product.price)} · остаток {product.stock - product.reserved} · v{product.version}</p>
                  <p>{product.fragile ? "Хрупкое. " : ""}{product.comment}</p>
                  {product.rejectReason && <p className="pill bad">Отказ: {product.rejectReason}</p>}
                  <div className="row">
                    <button className="btn ghost tiny" onClick={() => setDraft(product)}>Править</button>
                    {["draft", "unpublished"].includes(product.status) && (
                      <button className="btn tiny" onClick={() => run({ type: "SUBMIT_PRODUCT", productId: product.id })}>На модерацию · M</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "orders" && (
          <div className="list">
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
            {orders.map((order) => (
              <div key={order.id} className="panel">
                <div className="spread"><b>{order.id}</b><Pill>{ORDER_STATUS[order.status]}</Pill></div>
                {order.suborders.filter((sub) => sub.sellerId === sellerId).map((sub) => (
                  <div key={sub.sellerId}>
                    <span className="muted">Ваш субзаказ: {ORDER_STATUS[sub.status] || sub.status}</span>
                    {sub.items.map((item) => <div key={item.productId}>{item.name} × {item.qty} · {rub(item.price)} · фиксация комиссии {Math.round(item.commissionRate * 100)}%</div>)}
                  </div>
                ))}
                {order.status === "paid" && order.suborders.some((sub) => sub.sellerId === sellerId && sub.status !== "fulfilled") && (
                  <button className="btn" onClick={() => run({ type: "FULFILL", orderId: order.id })}>Выполнен · S</button>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "returns" && (
          <div className="list">
            <SortBar
              value={returnSort}
              onChange={setReturnSort}
              options={[
                { id: "date", label: "Сначала новые" },
                { id: "status", label: "По статусу" },
              ]}
            />
            {tickets.map((ticket) => {
              const local = decision[ticket.id] || { decision: "refund", note: "", partialAmount: Math.round(ticket.price / 2), extraHold: true };
              const set = (patch) => setDecision((prev) => ({ ...prev, [ticket.id]: { ...local, ...patch } }));
              return (
                <div key={ticket.id} className="panel">
                  <b>{ticket.id}</b> <Pill>{RETURN_STATUS[ticket.status]}</Pill>
                  <p>{ticket.name} · {ticket.reason}</p>
                  <p className="muted">{ticket.comment}</p>
                  {["requested", "review"].includes(ticket.status) && (
                    <div className="form-grid">
                      <label className="field">Решение
                        <select value={local.decision} onChange={(event) => set({ decision: event.target.value })}>
                          <option value="refund">Возврат денег</option>
                          <option value="partial">Частичная компенсация</option>
                          <option value="reject">Отказ</option>
                        </select>
                      </label>
                      {local.decision === "partial" && (
                        <label className="field">Сумма<input type="number" value={local.partialAmount} onChange={(event) => set({ partialAmount: Number(event.target.value) })} /></label>
                      )}
                      <label className="field wide">Комментарий<input value={local.note} onChange={(event) => set({ note: event.target.value })} /></label>
                      <label className="check"><input type="checkbox" checked={local.extraHold} onChange={(event) => set({ extraHold: event.target.checked })} /> Удержать 700 ₽ за обратную доставку</label>
                      <button className="btn" onClick={() => {
                        const result = run({ type: "DECIDE_RETURN", returnId: ticket.id, ...local });
                        if (result.ok && local.decision !== "reject") {
                          const fresh = result;
                          if (fresh.act) {
                            const updated = { ...ticket, status: "refunded", decision: local.decision === "partial" ? "Частичная компенсация" : "Возврат денег", compensation: local.decision === "partial" ? local.partialAmount : ticket.price * ticket.qty };
                            printAct(updated, user.name);
                          }
                        }
                      }}>Решение · D</button>
                    </div>
                  )}
                  {ticket.status === "refunded" && (
                    <button className="btn ghost" onClick={() => printAct(ticket, user.name)}>Акт PDF</button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === "finance" && (
          <div>
            <p className="lead">Начислено = оплачено − комиссия − удержания + корректировки. Отрицательная сумма не выплачивается, а уходит в следующий период.</p>
            <SortBar
              value={payoutSort}
              onChange={setPayoutSort}
              options={[
                { id: "period", label: "Сначала новый период" },
                { id: "net", label: "По сумме к выплате" },
              ]}
            />
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Период</th><th>Оплачено</th><th>Комиссия</th><th>Удержания</th><th>Корректировки</th><th>К выплате</th><th>Статус</th></tr></thead>
                <tbody>
                  {payouts.map((item) => (
                    <tr key={item.id}>
                      <td>{item.id}</td><td>{item.period}</td><td>{rub(item.gross)}</td><td>{rub(item.commission)}</td>
                      <td>{rub(item.holds)}</td><td>{rub(item.adjustments)}</td><td>{rub(item.net)}{item.carryOut > 0 ? ` + удержание ${rub(item.carryOut)}` : ""}</td><td>{item.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => downloadCsv(`payouts-${sellerId}.csv`, [["id", "period", "net", "status"], ...payouts.map((item) => [item.id, item.period, item.net, item.status])])}>Экспорт CSV</button>
            <div className="banner" style={{ marginTop: 12 }}>
              <button className="btn danger" onClick={() => run({ type: "PROBE_FOREIGN" })}>Запросить покупателей чужой оптики</button>
              <p className="muted">Сервер ответит 403 и запишет AUDIT. Список чужих покупателей не придёт.</p>
            </div>
          </div>
        )}

        {tab === "import" && (
          <ImportPanel
            csv={csv}
            setCsv={setCsv}
            products={products}
            onSave={() => run({ type: "IMPORT_CSV", text: csv })}
          />
        )}
      </div>
    </Guard>
  );
}
