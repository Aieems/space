import Calendar from "../Calendar/Calendar";
import "./CalendarSection.css";

export default function CalendarSection() {
  return (
    <section className="calendar-section" id="calendar-section">
      <h2 className="calendar-section__title">Календарь событий NASA</h2>
      <Calendar />
    </section>
  );
}