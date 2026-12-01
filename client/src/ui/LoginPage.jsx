import { useState } from "react";
import { useStore } from "../domain/Store";

export function LoginPage() {
  const { login, register, requestReset, confirmReset, ui } = useStore();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [resetStep, setResetStep] = useState("email");
  const [previewUrl, setPreviewUrl] = useState("");

  const submitLogin = (event) => {
    event.preventDefault();
    login(email, password);
  };

  const submitRegister = (event) => {
    event.preventDefault();
    if (password !== confirm) return;
    register({ name, email, password, phone });
  };

  const submitForgot = async (event) => {
    event.preventDefault();
    const result = await requestReset(email);
    if (!result?.ok) return;
    setPreviewUrl(result.previewUrl || "");
    setResetStep("code");
    setPassword("");
    setConfirm("");
    setCode("");
  };

  const submitNewPassword = async (event) => {
    event.preventDefault();
    if (password !== confirm) return;
    const result = await confirmReset({ email, code, password });
    if (!result?.ok) return;
    setMode("login");
    setResetStep("email");
    setCode("");
    setPreviewUrl("");
  };

  return (
    <div className="page">
      <p className="kicker">{mode === "login" ? "Вход" : mode === "reset" ? "Письмо с кодом" : "Новая учётная запись"}</p>
      <h1>{mode === "login" ? "Войти в АстроХаб" : mode === "reset" ? "Восстановление пароля" : "Регистрация"}</h1>
      <p className="lead">
        {mode === "login"
          ? "Введите почту и пароль. Заказы, каталог и материалы хранятся в PostgreSQL."
          : mode === "reset"
            ? "На почту придёт код. Введите его и задайте новый пароль."
            : "После регистрации вы сможете покупать оптику и мерч. Роль покупателя назначается автоматически."}
      </p>
      {ui.blockNotice && (
        <div className="banner" style={{ marginBottom: 16 }}>
          Учётная запись заблокирована. Причина: {ui.blockNotice}
        </div>
      )}
      {mode === "login" ? (
        <form className="panel" style={{ maxWidth: 460 }} onSubmit={submitLogin}>
          <label className="field">Почта<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="field">Пароль<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="btn" style={{ marginTop: 12 }}>Войти</button>
          <button className="btn ghost" type="button" style={{ marginTop: 8 }} onClick={() => { setMode("register"); setEmail(""); setPassword(""); }}>
            Зарегистрироваться
          </button>
          <button className="btn ghost" type="button" style={{ marginTop: 8 }} onClick={() => { setMode("reset"); setResetStep("email"); setPreviewUrl(""); setPassword(""); }}>
            Забыли пароль?
          </button>
        </form>
      ) : mode === "reset" ? (
        <form className="panel" style={{ maxWidth: 460 }} onSubmit={resetStep === "email" ? submitForgot : submitNewPassword}>
          <label className="field">Почта<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={resetStep === "code"} /></label>
          {resetStep === "code" && (
            <>
              <label className="field">Код из письма<input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" required /></label>
              <label className="field">Новый пароль<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
              <label className="field">Новый пароль ещё раз<input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required /></label>
              {confirm && password !== confirm && <p className="muted">Пароли не совпадают</p>}
              {previewUrl && (
                <p className="muted"><a href={previewUrl} target="_blank" rel="noreferrer">Открыть письмо с кодом</a></p>
              )}
            </>
          )}
          <button className="btn" style={{ marginTop: 12 }} disabled={resetStep === "code" && password !== confirm}>
            {resetStep === "email" ? "Отправить код" : "Сохранить пароль"}
          </button>
          <button className="btn ghost" type="button" style={{ marginTop: 8 }} onClick={() => setMode("login")}>
            Вернуться ко входу
          </button>
        </form>
      ) : (
        <form className="panel" style={{ maxWidth: 460 }} onSubmit={submitRegister}>
          <label className="field">Имя<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label className="field">Почта<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label className="field">Телефон<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+7 900 000-00-00" /></label>
          <label className="field">Пароль<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          <label className="field">Пароль ещё раз<input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required /></label>
          {confirm && password !== confirm && <p className="muted">Пароли не совпадают</p>}
          <button className="btn" style={{ marginTop: 12 }} disabled={password !== confirm}>Зарегистрироваться</button>
          <button className="btn ghost" type="button" style={{ marginTop: 8 }} onClick={() => setMode("login")}>
            Уже есть аккаунт
          </button>
        </form>
      )}
    </div>
  );
}
