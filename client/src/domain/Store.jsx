import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apply } from "./engine";

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const [state, setState] = useState(null);
  const [dbError, setDbError] = useState("");
  const [sessionId, setSessionId] = useState(() => localStorage.getItem("astrohub-session") || null);
  const [toasts, setToasts] = useState([]);
  const dirty = useRef(false);
  const saveTail = useRef(Promise.resolve());
  const [ui, setUi] = useState({
    view: "home",
    params: {},
    theme: localStorage.getItem("astrohub-theme") || "astro",
    searchOpen: false,
    helpOpen: false,
    backupType: "full",
    hotkey: null,
    blockNotice: "",
  });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/state")
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json();
      })
      .then((loaded) => {
        if (!cancelled) setState(loaded);
      })
      .catch(() => {
        if (!cancelled) setDbError("База space недоступна. Запустите сервер: npm start в папке проекта.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!state || !dirty.current) return;
    dirty.current = false;
    const snapshot = state;
    saveTail.current = saveTail.current.then(async () => {
      const response = await fetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(snapshot),
      });
      if (!response.ok) throw new Error(await response.text());
    }).catch(() => {
      toast("Не удалось записать изменения в PostgreSQL", "bad");
    });
  }, [state]);

  useEffect(() => {
    document.documentElement.dataset.theme = ui.theme;
    localStorage.setItem("astrohub-theme", ui.theme);
  }, [ui.theme]);

  const user = state?.users?.find((item) => item.id === sessionId) || null;

  const toast = (message, tone = "info") => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((list) => [...list, { id, message, tone }]);
    setTimeout(() => {
      setToasts((list) => list.filter((item) => item.id !== id));
    }, 4200);
  };

  const run = (action) => {
    const { state: next, result } = apply(state, { ...action, actorId: action.actorId ?? user?.id });
    if (next !== state) {
      dirty.current = true;
      setState(next);
    }
    if (result.message) toast(result.message, result.ok ? "ok" : "bad");
    return result;
  };

  const stateRef = useRef(state);
  stateRef.current = state;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    const timer = setInterval(() => {
      let current = stateRef.current;
      if (!current) return;
      const policy = current.settings?.autoBackup;
      if (policy?.enabled && policy.nextAt && new Date(policy.nextAt).getTime() <= Date.now()) {
        const backup = apply(current, { type: "RUN_DUE_BACKUP" });
        if (backup.state !== current && !backup.result.unchanged) {
          current = backup.state;
          dirty.current = true;
          setState(current);
          if (backup.result.message) toastRef.current(backup.result.message, backup.result.ok ? "ok" : "bad");
        }
      }
      if (current.settings?.dataArchive?.enabled === false) return;
      const archived = apply(current, { type: "RUN_DUE_ARCHIVE" });
      if (archived.state === current || archived.result.unchanged) return;
      dirty.current = true;
      setState(archived.state);
      if (archived.result.message) toastRef.current(archived.result.message, archived.result.ok ? "ok" : "bad");
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sessionId || !state) return;
    const minutes = Number(state.settings?.security?.sessionMinutes) || 30;
    const started = Number(localStorage.getItem("astrohub-session-at") || 0);
    if (!started) {
      localStorage.setItem("astrohub-session-at", String(Date.now()));
      return;
    }
    if (Date.now() - started <= minutes * 60000) return;
    setSessionId(null);
    localStorage.removeItem("astrohub-session");
    localStorage.removeItem("astrohub-session-at");
    setUi((prev) => ({ ...prev, view: "login", params: {} }));
    toast("Сессия истекла. Войдите снова.");
  }, [sessionId, state]);

  useEffect(() => {
    if (!user?.blocked) return;
    const reason = String(user.blockReason || "").trim() || "Учётная запись заблокирована";
    setSessionId(null);
    localStorage.removeItem("astrohub-session");
    setUi((prev) => ({ ...prev, view: "login", params: {}, blockNotice: reason }));
    toast(`Вход закрыт. Причина: ${reason}`, "bad");
  }, [user?.id, user?.blocked]);

  const api = useMemo(() => {
    const go = (view, params = {}) => setUi((prev) => ({ ...prev, view, params, searchOpen: false, helpOpen: false }));
    return { go };
  }, []);

  const value = {
    state,
    user,
    ui,
    toasts,
    toast,
    go(view, params = {}) {
      setUi((prev) => ({ ...prev, view, params, searchOpen: false, helpOpen: false }));
    },
    setUi,
    login(email, password) {
      const found = state.users.find((item) => item.email === email.trim().toLowerCase());
      if (!found || found.password !== password) {
        if (found) run({ type: "FAIL_LOGIN", userId: found.id });
        else toast("Неверная почта или пароль", "bad");
        return;
      }
      if (found.blocked) {
        const reason = String(found.blockReason || "").trim() || "Учётная запись заблокирована";
        setUi((prev) => ({ ...prev, view: "login", blockNotice: reason }));
        toast(`Учётная запись заблокирована. Причина: ${reason}`, "bad");
        return;
      }
      run({ type: "NOTE_LOGIN", userId: found.id });
      setSessionId(found.id);
      localStorage.setItem("astrohub-session", found.id);
      localStorage.setItem("astrohub-session-at", String(Date.now()));
      setUi((prev) => ({ ...prev, blockNotice: "" }));
      toast(`Вход: ${found.name}`);
      const home = {
        dba: "admin",
        moderator: "moderation",
        editor: "editor",
        seller: "seller",
        buyer: "orders",
        reader: "home",
      };
      setUi((prev) => ({ ...prev, view: home[found.role] || "home", params: {} }));
    },
    async requestReset(email) {
      const response = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(data.message || "Не удалось отправить письмо", "bad");
        return { ok: false, message: data.message };
      }
      toast(data.message || "Письмо отправлено");
      return data;
    },
    async confirmReset({ email, code, password }) {
      const response = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(data.message || "Не удалось сменить пароль", "bad");
        return { ok: false, message: data.message };
      }
      const loaded = await fetch("/api/state");
      if (loaded.ok) {
        dirty.current = false;
        setState(await loaded.json());
      }
      toast(data.message || "Пароль изменён");
      setUi((prev) => ({ ...prev, view: "login", params: {}, blockNotice: "" }));
      return data;
    },
    register(form) {
      const result = run({ type: "REGISTER", user: form });
      if (!result?.ok || !result.userId) return result;
      setSessionId(result.userId);
      localStorage.setItem("astrohub-session", result.userId);
      localStorage.setItem("astrohub-session-at", String(Date.now()));
      setUi((prev) => ({
        ...prev,
        blockNotice: "",
        view: "catalog",
        params: {},
      }));
      return result;
    },
    logout() {
      setSessionId(null);
      localStorage.removeItem("astrohub-session");
      localStorage.removeItem("astrohub-session-at");
      setUi((prev) => ({ ...prev, view: "home", params: {} }));
    },
    async reset() {
      const response = await fetch("/api/reset", { method: "POST" });
      if (!response.ok) {
        toast("Не удалось сбросить базу", "bad");
        return;
      }
      dirty.current = false;
      setState(await response.json());
      setSessionId(null);
      localStorage.removeItem("astrohub-session");
      toast("Демо-данные в базе space сброшены");
      setUi((prev) => ({ ...prev, view: "home", params: {} }));
    },
    adopt(next) {
      dirty.current = false;
      setState(next);
    },
    run,
    toggleTheme() {
      setUi((prev) => ({ ...prev, theme: prev.theme === "astro" ? "day" : "astro" }));
    },
    api,
  };

  if (!state) {
    return (
      <div className="page">
        <p className="kicker">PostgreSQL</p>
        <h1>{dbError || "Подключение к базе space…"}</h1>
      </div>
    );
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("Store missing");
  return ctx;
}
