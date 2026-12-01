import NewsCard from "../NewsCard/NewsCard";
import { useStore } from "../../domain/Store";
import "./NewsSection.css";

export default function NewsSection() {
  const { state } = useStore();
  const news = (state.articles || []).filter((item) => item.status === "published");

  return (
    <section id="news-section" className="news-section">
      <h2 className="news-section__title">Космические новости</h2>
      <div className="news-section__grid">
        {news.map((item) => (
          <NewsCard
            key={item.id}
            news={{
              id: item.id,
              title: item.title,
              date: (item.publishAt || "").slice(0, 10),
              text: item.lead || item.body,
              image: item.image,
            }}
          />
        ))}
      </div>
    </section>
  );
}
