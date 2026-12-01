import "./EventCard.css";

export default function EventCard({ event, promo }) {
  const label = new Date(`${event.date}T12:00:00`).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
  return (
    <div className="event-card">
      <div className="event-card__date">{label}</div>
      <div className="event-card__content">
        <h4 className="event-card__title">{event.title}</h4>
        <p className="event-card__description">{event.description}</p>
        <span className="event-card__category">{event.category}</span>
        {promo && <span className="event-card__promo">{promo.code} −{promo.percent}%</span>}
      </div>
    </div>
  );
}