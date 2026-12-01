import { useEffect, useMemo, useState } from "react";
import EventCard from "../EventCard/EventCard";
import "./Calendar.css";

export default function Calendar({ events = [], promos = [] }) {
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(todayKey);
  const { year, month } = cursor;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const leadingEmpty = firstWeekday === 0 ? 6 : firstWeekday - 1;
  const monthTitle = new Date(year, month, 1).toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;

  const byDate = useMemo(() => {
    const map = new Map();
    events.forEach((event) => {
      const list = map.get(event.date) || [];
      list.push(event);
      map.set(event.date, list);
    });
    return map;
  }, [events]);

  const monthEvents = events
    .filter((event) => String(event.date).startsWith(prefix))
    .sort((a, b) => a.date.localeCompare(b.date));
  const selectedEvents = byDate.get(selected) || [];
  const selectedLabel = selected
    ? new Date(`${selected}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })
    : monthTitle;

  const shift = (delta) => {
    const date = new Date(year, month + delta, 1);
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.target.matches("input, textarea, select")) return;
      if (event.key === "ArrowLeft") shift(-1);
      if (event.key === "ArrowRight") shift(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="calendar-container">
      <div className="calendar">
        <div className="calendar__nav">
          <button type="button" className="btn ghost" onClick={() => shift(-1)} aria-label="Предыдущий месяц">←</button>
          <h2 className="calendar__title">{monthTitle}</h2>
          <button type="button" className="btn ghost" onClick={() => shift(1)} aria-label="Следующий месяц">→</button>
        </div>
        <button
          type="button"
          className="btn ghost tiny"
          onClick={() => {
            setCursor({ year: today.getFullYear(), month: today.getMonth() });
            setSelected(todayKey);
          }}
        >
          Сегодня
        </button>
        <div className="calendar__grid">
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => (
            <div key={day} className="calendar__weekday">{day}</div>
          ))}
          {Array.from({ length: leadingEmpty }).map((_, index) => (
            <div key={`empty-${index}`} className="calendar__empty" />
          ))}
          {Array.from({ length: daysInMonth }, (_, index) => index + 1).map((day) => {
            const date = `${prefix}-${String(day).padStart(2, "0")}`;
            const dayEvents = byDate.get(date) || [];
            const className = [
              "calendar__day",
              dayEvents.length ? "calendar__day--event" : "",
              date === selected ? "calendar__day--selected" : "",
              date === todayKey ? "calendar__day--today" : "",
            ].filter(Boolean).join(" ");
            return (
              <button key={date} type="button" className={className} onClick={() => setSelected(date)}>
                <span className="calendar__day-number">{day}</span>
                {dayEvents.length > 0 && <span className="calendar__event-dot" title={dayEvents.map((item) => item.title).join(", ")} />}
                {dayEvents[0] && <span className="calendar__hint">{dayEvents[0].title}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="events-panel">
        <h3 className="events-panel__title">{selectedLabel}</h3>
        {selectedEvents.length === 0 && <p className="muted">В этот день событий нет. Точки на сетке отмечают дни с наблюдениями и запусками.</p>}
        {selectedEvents.map((event) => (
          <EventCard
            key={event.id}
            event={event}
            promo={promos.find((item) => item.eventId === event.id && item.active)}
          />
        ))}
        <h3 className="events-panel__title">В этом месяце</h3>
        {monthEvents.length === 0 && <p className="muted">В {monthTitle} событий нет. Листайте месяцы стрелками.</p>}
        <div className="events-panel__all">
          {monthEvents.map((event) => (
            <button key={event.id} type="button" className="calendar__jump" onClick={() => setSelected(event.date)}>
              <b>{event.date.slice(8)}</b>
              <span>{event.title}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
