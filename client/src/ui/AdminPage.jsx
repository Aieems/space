import { useEffect, useState } from "react";
import { useStore } from "../domain/Store";
import { BACKUP_TYPE, ROLE_LABEL, ROLES, formatWhen, maskEmail, maskPhone, rub, userPulse } from "../domain/labels";
import { integrityReport } from "../domain/engine";
import { downloadCsv } from "./download";
import { Guard, Pill } from "./bits";

export function AdminPage() {
  const { state, user, ui, run, setUi, toast, adopt } = useStore();
  const [tab, setTab] = useState(ui.params.tab || "users");
  const [form, setForm] = useState({ name: "", email: "", role: "reader", phone: "" });
  const [restoreId, setRestoreId] = useState(ui.params.restoreId || "");
  const [confirm, setConfirm] = useState(false);
  const [policy, setPolicy] = useState(state.settings);
  const [statement, setStatement] = useState("payoutId,amount,date\nPAY-MRC-10,2720,2026-10-09");
  const [logLevel, setLogLevel] = useState("ALL");
  const [blockFor, setBlockFor] = useState(null);
  const [blockReason, setBlockReason] = useState("");
  const [autoEvery, setAutoEvery] = useState("5");
  const [autoType, setAutoType] = useState("full");
  const [dbStats, setDbStats] = useState(null);
  const [archiveView, setArchiveView] = useState(null);
  const [archiveDays, setArchiveDays] = useState(365);
  const [archiving, setArchiving] = useState(false);
  const [activity, setActivity] = useState("all");
  const [measuring, setMeasuring] = useState(false);
  const security = state.settings.security || {
    passwordAlgo: "bcrypt",
    bcryptCost: 12,
    backupCipher: "AES-256-GCM",
    tls: "TLS 1.3",
    hideRawPassword: true,
    dbTrigger: true,
    minPassword: 5,
    lockAfterFails: 5,
    sessionMinutes: 30,
    maskPhone: true,
    maskEmail: true,
  };
  const [guard, setGuard] = useState(security);
  const pulses = state.users.map((item) => ({ item, pulse: userPulse(item, state.audit) }));
  const pulseCount = pulses.reduce((bag, row) => {
    bag[row.pulse.key] = (bag[row.pulse.key] || 0) + 1;
    return bag;
  }, {});
  const sample = (state.dbMetrics || [])[0] || null;
  const auto = state.settings.autoBackup || { enabled: false };
  const report = integrityReport(state);

  useEffect(() => {
    if (tab !== "metrics") return undefined;
    let cancel = false;
    fetch("/api/metrics")
      .then((response) => response.json())
      .then((body) => {
        if (!cancel) setDbStats(body.stats || null);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [tab]);

  useEffect(() => {
    if (tab !== "archive") return undefined;
    const days = Number(archiveDays);
    if (!Number.isFinite(days) || days < 0) return undefined;
    let cancel = false;
    const handle = setTimeout(() => {
      fetch(`/api/archive?days=${days}`)
        .then((response) => response.json())
        .then((body) => {
          if (!cancel) setArchiveView(body);
        })
        .catch(() => {});
    }, 200);
    return () => {
      cancel = true;
      clearTimeout(handle);
    };
  }, [tab, archiveDays]);

  useEffect(() => {
    if (ui.params.tab) setTab(ui.params.tab);
    if (ui.params.restoreId) setRestoreId(ui.params.restoreId);
  }, [ui.params]);

  useEffect(() => {
    if (!ui.hotkey || user?.role !== "dba") return;
    if (ui.hotkey.key === "b") {
      setTab("backup");
      run({ type: "BACKUP", backupType: ui.backupType || "full" });
    }
    if (ui.hotkey.key === "v") {
      const latest = state.backups.find((item) => item.status === "success");
      setTab("backup");
      if (latest) setRestoreId(latest.id);
    }
    if (ui.hotkey.key === "l") setTab("journal");
  }, [ui.hotkey]);

  const logs = state.logs.filter((item) => logLevel === "ALL" || item.level === logLevel);

  return (
    <Guard allow={["dba"]} user={user}>
      <div className="page wide">
        <p className="kicker">Администратор базы данных</p>
        <h1>База, доступ и копии</h1>
        <div className="tabs">
          {[
            ["users", "Пользователи"],
            ["metrics", "Метрики БД"],
            ["security", "Защита данных"],
            ["backup", "Backup / Restore"],
            ["journal", "Журнал операций"],
            ["logs", "Системные логи"],
            ["archive", "Архив"],
            ["audit", "Аудит"],
          ].map(([id, label]) => (
            <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === "users" && (
          <>
          <div className="grid stats">
            <div className="stat"><em>Активные</em><b>{pulseCount.active || 0}</b></div>
            <div className="stat"><em>Давно не входили</em><b>{pulseCount.quiet || 0}</b></div>
            <div className="stat"><em>Устаревшие</em><b>{pulseCount.stale || 0}</b></div>
            <div className="stat"><em>Заблокированные</em><b>{pulseCount.blocked || 0}</b></div>
          </div>
          <div className="filters" style={{ margin: "16px 0" }}>
            {[
              ["all", "Все"],
              ["active", "Активные"],
              ["quiet", "Давно не входили"],
              ["stale", "Устаревшие"],
              ["blocked", "Заблокированные"],
            ].map(([id, label]) => (
              <button key={id} className={`tab ${activity === id ? "on" : ""}`} onClick={() => setActivity(id)}>{label}</button>
            ))}
          </div>
          <div className="grid two">
            <form className="panel" onSubmit={(event) => { event.preventDefault(); run({ type: "CREATE_USER", user: form }); }}>
              <h3>Новая учётная запись</h3>
              <div className="form-grid">
                <label className="field">Имя<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
                <label className="field">Почта<input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
                <label className="field">Телефон<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
                <label className="field">Роль
                  <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                    {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
                  </select>
                </label>
              </div>
              <p className="muted">Пароль новой учётки собирается по правилу защиты и показывается один раз при создании.</p>
              <button className="btn">Создать</button>
            </form>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Имя</th><th>Статус</th><th>Был в сети</th><th>Почта</th><th>Телефон</th><th>Роль</th><th></th></tr></thead>
                <tbody>
                  {pulses.filter((row) => activity === "all" || row.pulse.key === activity).map(({ item, pulse }) => (
                    <tr key={item.id}>
                      <td>
                        {item.name}
                        {item.blocked && item.blockReason && <div className="muted">{item.blockReason}</div>}
                      </td>
                      <td><Pill tone={pulse.tone}>{pulse.label}</Pill></td>
                      <td>{formatWhen(pulse.last)}</td>
                      <td>{security.maskEmail ? maskEmail(item.email) : item.email}</td>
                      <td>{security.maskPhone ? maskPhone(item.phone) : (item.phone || "—")}</td>
                      <td>
                        <select value={item.role} onChange={(event) => run({ type: "SET_ROLE", userId: item.id, role: event.target.value })}>
                          {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
                        </select>
                      </td>
                      <td>
                        {item.blocked ? (
                          <button className="btn ghost tiny" onClick={() => run({ type: "SET_BLOCK", userId: item.id, blocked: false })}>
                            Разблокировать
                          </button>
                        ) : blockFor === item.id ? (
                          <form
                            className="stack"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const result = run({ type: "SET_BLOCK", userId: item.id, blocked: true, reason: blockReason });
                              if (result?.ok) {
                                setBlockFor(null);
                                setBlockReason("");
                              }
                            }}
                          >
                            <textarea
                              value={blockReason}
                              placeholder="Причина, её увидит пользователь"
                              onChange={(event) => setBlockReason(event.target.value)}
                            />
                            <div className="row">
                              <button className="btn tiny">Заблокировать</button>
                              <button type="button" className="btn ghost tiny" onClick={() => setBlockFor(null)}>Отмена</button>
                            </div>
                          </form>
                        ) : (
                          <button
                            className="btn ghost tiny"
                            onClick={() => {
                              setBlockFor(item.id);
                              setBlockReason("");
                            }}
                          >
                            Блокировать
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}

        {tab === "metrics" && (
          <MetricsPanel
            sample={sample}
            stats={dbStats}
            measuring={measuring}
            onMeasure={async () => {
              setMeasuring(true);
              try {
                const response = await fetch("/api/metrics", { method: "POST" });
                const body = await response.json();
                if (!response.ok) throw new Error(body.message || "Замер не выполнен");
                run({ type: "RECORD_METRICS", sample: body });
                if (body.stats) setDbStats(body.stats);
              } catch (error) {
                toast(error.message || "Замер не выполнен", "bad");
              } finally {
                setMeasuring(false);
              }
            }}
          />
        )}

        {tab === "security" && (
          <form className="grid two" onSubmit={(event) => { event.preventDefault(); run({ type: "SET_SECURITY", security: guard }); }}>
            <div className="panel">
              <h3>Алгоритмы защиты</h3>
              <div className="form-grid">
                <label className="field">Пароли
                  <select value={guard.passwordAlgo} onChange={() => setGuard({ ...guard, passwordAlgo: "bcrypt" })}>
                    <option value="bcrypt">bcrypt (pgcrypto)</option>
                  </select>
                </label>
                <label className="field">Стоимость bcrypt
                  <select value={guard.bcryptCost} onChange={(event) => setGuard({ ...guard, bcryptCost: Number(event.target.value) })}>
                    <option value={10}>10</option>
                    <option value={12}>12</option>
                    <option value={14}>14</option>
                  </select>
                </label>
                <label className="field">Шифрование копий
                  <select value={guard.backupCipher} onChange={() => setGuard({ ...guard, backupCipher: "AES-256-GCM" })}>
                    <option value="AES-256-GCM">AES-256-GCM</option>
                  </select>
                </label>
                <label className="field">Канал
                  <select value={guard.tls} onChange={() => setGuard({ ...guard, tls: "TLS 1.3" })}>
                    <option value="TLS 1.3">TLS 1.3</option>
                  </select>
                </label>
              </div>
              <label className="check"><input type="checkbox" checked={guard.hideRawPassword} onChange={(event) => setGuard({ ...guard, hideRawPassword: event.target.checked })} /> Сырой пароль в ответах API не отдаётся</label>
              <label className="check"><input type="checkbox" checked={guard.dbTrigger} onChange={(event) => setGuard({ ...guard, dbTrigger: event.target.checked })} /> В базе пароль закрывает политика хранения, не открытый текст в журнале</label>
            </div>
            <div className="panel">
              <h3>Правила безопасности</h3>
              <div className="form-grid">
                <label className="field">Минимальная длина пароля<input type="number" value={guard.minPassword} onChange={(event) => setGuard({ ...guard, minPassword: Number(event.target.value) })} /></label>
                <label className="field">Блокировка после неудачных входов<input type="number" value={guard.lockAfterFails} onChange={(event) => setGuard({ ...guard, lockAfterFails: Number(event.target.value) })} /></label>
                <label className="field">Сессия, минут<input type="number" value={guard.sessionMinutes} onChange={(event) => setGuard({ ...guard, sessionMinutes: Number(event.target.value) })} /></label>
              </div>
              <label className="check"><input type="checkbox" checked={guard.maskPhone} onChange={(event) => setGuard({ ...guard, maskPhone: event.target.checked })} /> Маскировать телефон в журнале</label>
              <label className="check"><input type="checkbox" checked={guard.maskEmail} onChange={(event) => setGuard({ ...guard, maskEmail: event.target.checked })} /> Частично маскировать email в списках и экспорте</label>
              <button className="btn">Сохранить защиту</button>
            </div>
          </form>
        )}

        {tab === "backup" && (
          <div className="grid two">
            <div className="panel">
              <h3>Создать копию</h3>
              <div className="list">
                {[
                  ["full", "Полный — вся база"],
                  ["differential", "Дифференциальный — изменения после полного"],
                  ["journal", "Журнальный — журнал транзакций"],
                ].map(([type, label]) => (
                  <label key={type} className="check">
                    <input type="radio" name="btype" checked={ui.backupType === type} onChange={() => setUi((prev) => ({ ...prev, backupType: type }))} />
                    {label}
                  </label>
                ))}
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn" onClick={() => run({ type: "BACKUP", backupType: ui.backupType })}>Создать · B</button>
                <button className="btn danger" onClick={() => run({ type: "BACKUP", backupType: ui.backupType, simulateFail: true })}>Имитировать сбой</button>
              </div>
              <h3 style={{ marginTop: 18 }}>Автоматическое копирование</h3>
              <div className="form-grid">
                <label className="field">Как часто
                  <select value={autoEvery} onChange={(event) => setAutoEvery(event.target.value)} disabled={auto.enabled}>
                    <option value="1">Каждый день</option>
                    <option value="3">Каждые 3 дня</option>
                    <option value="5">Каждые 5 дней</option>
                    <option value="7">Каждые 7 дней</option>
                    <option value="14">Каждые 14 дней</option>
                    <option value="30">Каждые 30 дней</option>
                    <option value="2m">Каждые 2 минуты — проверка</option>
                  </select>
                </label>
                <label className="field">Тип копии
                  <select value={autoType} onChange={(event) => setAutoType(event.target.value)} disabled={auto.enabled}>
                    <option value="full">Полный</option>
                    <option value="differential">Дифференциальный</option>
                    <option value="journal">Журнальный</option>
                  </select>
                </label>
              </div>
              {auto.enabled ? (
                <>
                  <p className="muted">
                    Включено: {BACKUP_TYPE[auto.backupType] || auto.backupType},{" "}
                    {auto.everyMinutes ? `каждые ${auto.everyMinutes} мин` : auto.everyDays === 1 ? "каждый день" : `каждые ${auto.everyDays} дн.`}
                    {auto.nextAt ? `. Следующая копия: ${formatWhen(auto.nextAt)}` : ""}.
                  </p>
                  <button className="btn danger" onClick={() => run({ type: "SET_AUTO_BACKUP", enabled: false })}>Остановить автокопию</button>
                </>
              ) : (
                <button
                  className="btn"
                  onClick={() => run({
                    type: "SET_AUTO_BACKUP",
                    enabled: true,
                    backupType: autoType,
                    everyDays: autoEvery.endsWith("m") ? 0 : Number(autoEvery),
                    everyMinutes: autoEvery.endsWith("m") ? 2 : 0,
                  })}
                >
                  Активировать автокопию
                </button>
              )}
              <h3 style={{ marginTop: 18 }}>Расписание и хранение</h3>
              <div className="form-grid">
                <label className="field">Полный, время<input value={policy.fullAt} onChange={(event) => setPolicy({ ...policy, fullAt: event.target.value })} /></label>
                <label className="field">Дифференциальный, часы
                  <select value={policy.differentialHours} onChange={(event) => setPolicy({ ...policy, differentialHours: Number(event.target.value) })}>
                    <option value={6}>6</option>
                    <option value={12}>12</option>
                    <option value={24}>24</option>
                  </select>
                </label>
                <label className="field">Хранить, дней<input type="number" value={policy.retentionDays} onChange={(event) => setPolicy({ ...policy, retentionDays: Number(event.target.value) })} /></label>
                <label className="check"><input type="checkbox" checked={policy.journalOnCritical} onChange={(event) => setPolicy({ ...policy, journalOnCritical: event.target.checked })} /> Журнальный backup для критичных операций</label>
              </div>
              <button className="btn ghost" onClick={() => run({ type: "SET_POLICY", ...policy })}>Сохранить политику</button>
              <p className="muted">Ночной полный в {state.settings.fullAt}, дифференциальный каждые {state.settings.differentialHours} ч, хранение {state.settings.retentionDays} дней. Копии лежат в локальном защищённом архиве демо.</p>
            </div>
            <div>
              <div className="banner">Проверка базы сейчас: {report.ok ? "связи целы" : report.issues.join("; ")}.</div>
              <div className="list" style={{ marginTop: 12 }}>
                {state.backups.map((item) => (
                  <button key={item.id} className="card" onClick={() => setRestoreId(item.id)}>
                    <div className="spread">
                      <b>{item.id}</b>
                      <Pill tone={item.status === "success" ? "ok" : "bad"}>{item.status}</Pill>
                    </div>
                    <span>{BACKUP_TYPE[item.type]} · {formatWhen(item.createdAt)} · {item.size} байт</span>
                    <span className="muted">{item.note}{item.error ? ` · ${item.error}` : ""} · {item.checksum || "нет суммы"}</span>
                  </button>
                ))}
              </div>
              <form className="panel" style={{ marginTop: 12 }} onSubmit={(event) => {
                event.preventDefault();
                run({ type: "RESTORE", backupId: restoreId, confirm });
              }}>
                <h3>Восстановление</h3>
                <label className="field">Копия
                  <select value={restoreId} onChange={(event) => setRestoreId(event.target.value)}>
                    <option value="">Выберите</option>
                    {state.backups.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.status}</option>)}
                  </select>
                </label>
                <label className="check"><input type="checkbox" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} /> Подтверждаю восстановление базы</label>
                <button className="btn danger">Восстановить · V</button>
              </form>
            </div>
          </div>
        )}

        {tab === "journal" && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Копия</th><th>Тип</th><th>Когда</th><th>Статус</th><th>Ошибка</th></tr></thead>
              <tbody>
                {state.backups.map((item) => (
                  <tr key={item.id}><td>{item.id}</td><td>{BACKUP_TYPE[item.type]}</td><td>{formatWhen(item.createdAt)}</td><td>{item.status}</td><td>{item.error || "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "logs" && (
          <div>
            <div className="filters">
              {["ALL", "INFO", "WARN", "ERROR", "AUDIT"].map((level) => (
                <button key={level} className={`tab ${logLevel === level ? "on" : ""}`} onClick={() => setLogLevel(level)}>{level}</button>
              ))}
            </div>
            <div className="list">
              {logs.map((item) => (
                <div key={item.id} className="panel"><Pill tone={item.level === "ERROR" ? "bad" : item.level === "WARN" ? "warn" : "ok"}>{item.level}</Pill> {formatWhen(item.at)} — {item.message}</div>
              ))}
            </div>
            <h3>Уведомления администратору</h3>
            {state.notifications.length === 0 && <p className="muted">Нет новых уведомлений.</p>}
            {state.notifications.map((item) => <div key={item.id} className="panel">{item.text}</div>)}
            <h3>Выписка для матчинга выплат</h3>
            <label className="field"><textarea value={statement} onChange={(event) => setStatement(event.target.value)} /></label>
            <button className="btn ghost" onClick={() => run({ type: "MATCH_STATEMENT", text: statement })}>Сопоставить</button>
            <button className="btn ghost" onClick={() => downloadCsv("users-masked.csv", [["name", "email", "phone", "role", "status"], ...pulses.map(({ item, pulse }) => [item.name, security.maskEmail ? maskEmail(item.email) : item.email, security.maskPhone ? maskPhone(item.phone) : item.phone, item.role, pulse.label])])}>Экспорт пользователей (ПДн скрыты)</button>
          </div>
        )}

        {tab === "archive" && (
          <ArchivePanel
            view={archiveView}
            days={archiveDays}
            busy={archiving}
            onDays={setArchiveDays}
            onRun={async () => {
              setArchiving(true);
              try {
                const response = await fetch("/api/archive", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ actorId: user.id, actorName: user.name, days: Number(archiveDays) }),
                });
                const body = await response.json();
                if (!response.ok) throw new Error(body.message || "Архивация не выполнена");
                adopt(body.state);
                setArchiveView({ plan: body.plan, records: body.records, days: body.days, label: body.label });
                toast(body.moved ? `В архив перенесено записей: ${body.moved}` : "Под выбранный срок записей нет");
              } catch (error) {
                toast(error.message || "Архивация не выполнена", "bad");
              } finally {
                setArchiving(false);
              }
            }}
          />
        )}

        {tab === "audit" && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Когда</th><th>Кто</th><th>Действие</th><th>Объект</th><th>До</th><th>После</th><th>IP</th></tr></thead>
              <tbody>
                {state.audit.map((item) => (
                  <tr key={item.id}>
                    <td>{formatWhen(item.at)}</td>
                    <td>{item.actor}</td>
                    <td>{item.action}</td>
                    <td>{item.entity}</td>
                    <td>{item.before}</td>
                    <td>{item.after}</td>
                    <td>{item.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted">Суммы открытых выплат: {rub(state.payouts.reduce((sum, item) => sum + (item.status === "open" ? item.net : 0), 0))}.</p>
      </div>
    </Guard>
  );
}

function formatBytes(value) {
  const size = Number(value) || 0;
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} КБ`;
  return `${(size / 1024 / 1024).toFixed(1)} МБ`;
}

function MetricsPanel({ sample, stats, measuring, onMeasure }) {
  const rows = sample
    ? [
        ["SELECT", sample.selectMs],
        ["INSERT", sample.insertMs],
        ["UPDATE", sample.updateMs],
        ["DELETE", sample.deleteMs],
      ]
    : [];
  const total = rows.reduce((sum, [, ms]) => sum + ms, 0) || 1;
  const tuples = stats?.tuples || {};

  return (
    <div>
      <div className="spread">
        <div>
          <h2 style={{ margin: 0 }}>Метрики PostgreSQL</h2>
          <p className="muted">Счётчики из pg_stat_database и pg_stat_user_tables. Кнопка замеряет SELECT, INSERT, UPDATE и DELETE в базе space.</p>
        </div>
        <button className="btn" disabled={measuring} onClick={onMeasure}>{measuring ? "Замер…" : "Снять замер"}</button>
      </div>
      <div className="grid stats" style={{ marginTop: 16 }}>
        <div className="stat"><em>Размер базы</em><b>{stats ? formatBytes(stats.bytes) : "—"}</b></div>
        <div className="stat"><em>Соединения</em><b>{stats ? stats.connections?.total ?? stats.backends : "—"}</b></div>
        <div className="stat"><em>Активные / idle</em><b>{stats ? `${stats.connections?.active || 0}/${stats.connections?.idle || 0}` : "—"}</b></div>
        <div className="stat"><em>Попадание в кэш</em><b>{stats ? `${stats.cacheHit}%` : "—"}</b></div>
        <div className="stat"><em>Индексы, кэш</em><b>{stats ? `${stats.indexHit}%` : "—"}</b></div>
        <div className="stat"><em>Commit / rollback</em><b>{stats ? `${stats.commit}/${stats.rollback}` : "—"}</b></div>
        <div className="stat"><em>Тупики</em><b>{stats ? stats.deadlocks : "—"}</b></div>
        <div className="stat"><em>Временные файлы</em><b>{stats ? formatBytes(stats.tempBytes) : "—"}</b></div>
      </div>
      <div className="grid stats" style={{ marginTop: 16 }}>
        <div className="stat"><em>Чтение, мс</em><b>{sample ? sample.readMs : "—"}</b></div>
        <div className="stat"><em>Запись, мс</em><b>{sample ? sample.writeMs : "—"}</b></div>
        <div className="stat"><em>Запрос, мс</em><b>{sample ? sample.queryMs : "—"}</b></div>
        <div className="stat"><em>Запросов/с</em><b>{sample ? sample.qps : "—"}</b></div>
        <div className="stat"><em>Строк прочитано</em><b>{stats ? tuples.returned : "—"}</b></div>
        <div className="stat"><em>Строк вставлено</em><b>{stats ? tuples.inserted : "—"}</b></div>
        <div className="stat"><em>Строк изменено</em><b>{stats ? tuples.updated : "—"}</b></div>
        <div className="stat"><em>Строк удалено</em><b>{stats ? tuples.deleted : "—"}</b></div>
      </div>
      {sample && (
        <div className="grid two" style={{ marginTop: 16 }}>
          <div className="panel">
            <h3>Доля времени по типам запросов</h3>
            {rows.map(([name, ms]) => (
              <div key={name} style={{ marginTop: 10 }}>
                <div className="spread"><span>{name}</span><span>{Math.round((ms / total) * 100)}%</span></div>
                <div className="bar"><i style={{ width: `${Math.max(4, Math.round((ms / total) * 100))}%` }} /></div>
              </div>
            ))}
            <p className="muted">{formatWhen(sample.at)}</p>
          </div>
          <div className="panel">
            <div className="spread">
              <h3>Скорость запросов, мс</h3>
              <button className="btn ghost tiny" onClick={() => downloadCsv("db-metrics.csv", [["operation", "ms"], ...rows, ["read", sample.readMs], ["write", sample.writeMs], ["query", sample.queryMs], ["qps", sample.qps]])}>Экспорт CSV</button>
            </div>
            <table>
              <thead><tr><th>Операция</th><th>Среднее, мс</th></tr></thead>
              <tbody>
                {rows.map(([name, ms]) => (
                  <tr key={name}><td>{name}</td><td>{ms}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="table-wrap" style={{ marginTop: 16 }}>
        <table>
          <thead>
            <tr><th>Таблица</th><th>Строк</th><th>Размер</th><th>Seq scan</th><th>Index scan</th><th>INSERT</th><th>UPDATE</th><th>DELETE</th></tr>
          </thead>
          <tbody>
            {(stats?.tables || []).map((item) => (
              <tr key={item.name}>
                <td>{item.name}</td>
                <td>{item.live || (item.rows > 0 ? item.rows : 0)}</td>
                <td>{formatBytes(item.bytes)}</td>
                <td>{item.seqScan}</td>
                <td>{item.idxScan}</td>
                <td>{item.inserts}</td>
                <td>{item.updates}</td>
                <td>{item.deletes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const ARCHIVE_PRESETS = [
  [0, "Сейчас"],
  [1, "1 день"],
  [7, "7 дней"],
  [30, "30 дней"],
  [90, "90 дней"],
  [180, "Полгода"],
  [365, "1 год"],
];

function archivePhrase(days) {
  const count = Number(days);
  if (!Number.isFinite(count) || count < 0) return "укажите срок";
  if (count === 0) return "на момент архивации";
  const rounded = Math.round(count);
  const mod10 = rounded % 10;
  const mod100 = rounded % 100;
  let word = "дней";
  if (mod10 === 1 && mod100 !== 11) word = "день";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = "дня";
  return `старше ${rounded} ${word}`;
}

function ArchivePanel({ view, days, busy, onDays, onRun }) {
  const counts = view?.plan || {};
  const phrase = archivePhrase(days);
  const rows = [
    ["Закрытые, отменённые и возвращённые заказы", counts.orders || 0],
    ["Связанные позиции, подзаказы и возвраты этих заказов", counts.related || 0],
    ["Журнал аудита", counts.audit || 0],
    ["Системный журнал", counts.logs || 0],
    ["Закрытые возвраты", counts.returns || 0],
    ["Выплаченные расчёты", counts.payouts || 0],
    ["Пользователи без заказов и без входа", counts.users || 0],
  ];
  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Архив</h2>
      <p className="muted">
        Это не файл копии, а перенос строк из рабочих данных в таблицу archived_records.
        Срок выбирается в днях: 0 — прямо сейчас, любое другое число — только то, что старше.
        В одной транзакции снимок строки пишется в архив (таблица, код, причина, JSON), затем оригинал удаляется.
        У заказа сначала уходят позиции, подзаказы и возвраты. Логин и пароль в архив не попадают:
        у покупателя или читателя без заказов и без входа за выбранный срок логин меняется на archived-…, пароль стирается, вход блокируется, карточка остаётся.
      </p>
      <div className="filters">
        {ARCHIVE_PRESETS.map(([value, label]) => (
          <button key={value} className={`tab ${Number(days) === value ? "on" : ""}`} onClick={() => onDays(value)}>{label}</button>
        ))}
        <label className="field">Свой срок, дней
          <input type="number" min="0" max="36500" value={days} onChange={(event) => onDays(event.target.value === "" ? "" : Number(event.target.value))} />
        </label>
      </div>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead><tr><th>Что попадает ({phrase})</th><th>Сейчас к переносу</th></tr></thead>
          <tbody>
            {rows.map(([label, count]) => (
              <tr key={label}><td>{label}</td><td>{count}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn" style={{ marginTop: 12 }} disabled={busy || !view || !Number.isFinite(Number(days)) || Number(days) < 0} onClick={onRun}>
        {busy ? "Перенос…" : `Архивировать записи ${phrase}`}
      </button>
      <h3>Уже в архиве</h3>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Когда</th><th>Откуда</th><th>Код</th><th>Почему</th></tr></thead>
          <tbody>
            {(view?.records || []).length === 0 && (
              <tr><td colSpan={4}>Архив пуст.</td></tr>
            )}
            {(view?.records || []).map((item) => (
              <tr key={item.id}>
                <td>{formatWhen(item.archived_at)}</td>
                <td>{item.source_table}</td>
                <td>{item.source_id}</td>
                <td>{item.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
