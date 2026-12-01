export function downloadText(filename, content, type) {
  const blob = new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function downloadCsv(filename, rows) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`)
        .join(",")
    )
    .join("\n");
  downloadText(filename, `\uFEFF${csv}`, "text/csv;charset=utf-8");
}

export function printAct(ticket, sellerName) {
  const win = window.open("", "_blank", "noopener,noreferrer,width=720,height=900");
  if (!win) return;
  win.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Акт ${ticket.id}</title>
    <style>body{font-family:Georgia,serif;padding:40px;color:#1b1714}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:8px 0;border-bottom:1px solid #ddd}</style>
    </head><body>
    <p>АстроХаб · акт по возврату</p>
    <h1>${ticket.id}</h1>
    <table>
      <tr><td>Заказ</td><td>${ticket.orderId}</td></tr>
      <tr><td>Продавец</td><td>${sellerName}</td></tr>
      <tr><td>Позиция</td><td>${ticket.name}</td></tr>
      <tr><td>Причина</td><td>${ticket.reason}</td></tr>
      <tr><td>Решение</td><td>${ticket.decision || "—"}</td></tr>
      <tr><td>Компенсация покупателю</td><td>${ticket.compensation} ₽</td></tr>
      <tr><td>Сторно комиссии</td><td>${ticket.commissionBack || 0} ₽</td></tr>
      <tr><td>Корректировка продавца</td><td>${ticket.sellerDebit || 0} ₽</td></tr>
    </table>
    <p>Цены и комиссия зафиксированы на момент оплаты. Документ сформирован из демо-данных.</p>
    </body></html>`);
  win.document.close();
  win.focus();
  win.print();
}
