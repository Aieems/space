import { CATEGORY_LABEL } from "../domain/labels";

export function Pill({ children, tone }) {
  return <span className={`pill ${tone || ""}`}>{children}</span>;
}

export function Cover({ tone = "amber", kicker, title, image, alt }) {
  return (
    <div
      className={`cover tone-${tone}${image ? " cover-photo" : ""}`}
      style={image ? { backgroundImage: `linear-gradient(180deg, rgba(8,9,13,.12), rgba(8,9,13,.78)), url("${image}")` } : undefined}
      role={image ? "img" : undefined}
      aria-label={image ? (alt || title) : undefined}
    >
      <span>{kicker}</span>
      <strong>{title}</strong>
    </div>
  );
}

export function toneFor(category) {
  if (category === "optics") return "blue";
  if (category === "merch") return "rust";
  return "green";
}

export function categoryName(category) {
  return CATEGORY_LABEL[category] || category;
}

export function Guard({ allow, user, children }) {
  if (!user || !allow.includes(user.role)) {
    return (
      <div className="page">
        <p className="kicker">403</p>
        <h1>Недостаточно прав</h1>
        <p className="lead">
          Этот раздел закрыт для текущей роли. Войдите учётной записью с нужным доступом — попытка записана, если действие уходило на сервер.
        </p>
      </div>
    );
  }
  return children;
}

export function Empty({ children }) {
  return <p className="muted">{children}</p>;
}

export function SortBar({ label = "Сортировка", value, onChange, options }) {
  return (
    <label className="field sort-field">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}
