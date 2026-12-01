import { useStore } from "../domain/Store";
import { BACKUP_TYPE, CATEGORY_LABEL, rub } from "../domain/labels";
import { Guard } from "./bits";

export function ReportsPage() {
  const { state, user } = useStore();
  const paid = state.orders.filter((order) => order.status !== "cancelled");
  const lines = paid.flatMap((order) =>
    order.suborders.flatMap((sub) =>
      sub.items.map((item) => ({
        ...item,
        sellerId: sub.sellerId,
        at: order.createdAt,
        amount: item.price * item.qty,
      }))
    )
  );
  const gmv = lines.reduce((sum, item) => sum + item.amount, 0);
  const byCategory = Object.entries(
    lines.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + item.amount;
      return acc;
    }, {})
  );
  const bySeller = Object.entries(
    lines.reduce((acc, item) => {
      acc[item.sellerId] = (acc[item.sellerId] || 0) + item.amount;
      return acc;
    }, {})
  );
  const maxCat = Math.max(...byCategory.map(([, value]) => value), 1);
  const articles = state.articles.filter((item) => item.status === "published");
  const returns = state.returns;
  const backupOk = state.backups.filter((item) => item.status === "success").length;
  const backupBad = state.backups.filter((item) => item.status === "failed").length;
  const security = state.audit.filter((item) => /рол|лок|Backup|Restore|403|подмен/i.test(`${item.action} ${item.after}`));

  return (
    <Guard allow={["dba", "editor"]} user={user}>
      <div className="page">
        <p className="kicker">Аналитика</p>
        <h1>Отчёты</h1>
        <div className="grid stats">
          <div className="stat"><em>GMV</em><b>{rub(gmv)}</b></div>
          <div className="stat"><em>Заказы</em><b>{paid.length}</b></div>
          <div className="stat"><em>Backup ок / сбой</em><b>{backupOk}/{backupBad}</b></div>
          <div className="stat"><em>Ошибки NASA</em><b>{state.nasa.errorCount}</b></div>
        </div>

        <h2>Выручка по категориям</h2>
        {byCategory.map(([key, value]) => (
          <div key={key} style={{ marginBottom: 10 }}>
            <div className="spread"><span>{CATEGORY_LABEL[key] || key}</span><span>{rub(value)}</span></div>
            <div className="bar"><i style={{ width: `${(value / maxCat) * 100}%` }} /></div>
          </div>
        ))}
        <h3>По продавцам</h3>
        {bySeller.map(([id, value]) => (
          <p key={id}>{state.sellers.find((item) => item.id === id)?.name || id}: {rub(value)}</p>
        ))}

        <h2>Контент и покупки</h2>
        {articles.map((article) => {
          const conversion = article.reads ? Math.round(((article.purchases || 0) / article.reads) * 1000) / 10 : 0;
          return <p key={article.id}>{article.title}: {article.reads} прочтений, {article.purchases || 0} покупок из текста, конверсия {conversion}%</p>;
        })}

        <h2>Сезонность</h2>
        <p className="muted">Заказы в пределах 21 дня до астрособытия считаются пиком сезона.</p>
        {state.events.map((event) => {
          const eventTime = new Date(event.date).getTime();
          const near = lines.filter((item) => {
            const at = new Date(item.at).getTime();
            return at <= eventTime && eventTime - at <= 21 * 86400000;
          });
          const sum = near.reduce((acc, item) => acc + item.amount, 0);
          return <p key={event.id}>{event.title}: {rub(sum)}</p>;
        })}

        <h2>Возвраты</h2>
        {returns.length === 0 && <p>Заявок нет.</p>}
        {returns.map((item) => <p key={item.id}>{item.reason} · {item.name} · {item.status}</p>)}

        <h2>Резервные копии</h2>
        {["full", "differential", "journal"].map((type) => {
          const rows = state.backups.filter((item) => item.type === type);
          return <p key={type}>{BACKUP_TYPE[type]}: {rows.length}, успешных {rows.filter((item) => item.status === "success").length}</p>;
        })}
        <p>Восстановления в аудите: {state.audit.filter((item) => item.action === "Restore").length}</p>

        <h2>Безопасность</h2>
        {security.slice(0, 8).map((item) => (
          <p key={item.id}>{item.action} · {item.entity} · {item.after}</p>
        ))}
      </div>
    </Guard>
  );
}
