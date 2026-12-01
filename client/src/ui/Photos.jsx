import { useEffect } from "react";

export function PhotoCard({ photo, onOpen }) {
  return (
    <button type="button" className="card" onClick={() => onOpen(photo)}>
      {photo.image ? (
        <img
          className="shot"
          src={photo.hdurl || photo.image}
          alt={photo.title}
          onError={(event) => {
            const img = event.currentTarget;
            if (img.dataset.fallback) return;
            img.dataset.fallback = "1";
            img.src = img.src.replace(/~(large|medium)\./, "~thumb.");
          }}
        />
      ) : null}
      <b>{photo.title}</b>
      <span className="muted">{photo.source} · {photo.date}</span>
    </button>
  );
}

export function Lightbox({ photo, onClose }) {
  useEffect(() => {
    if (!photo) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photo, onClose]);

  if (!photo) return null;
  return (
    <div className="lightbox-back" onClick={onClose}>
      <div className="lightbox" onClick={(event) => event.stopPropagation()}>
        {photo.image && <img src={photo.hdurl || photo.image} alt={photo.title} />}
        <div>
          <p className="kicker">{photo.source} · {photo.date}</p>
          <h2>{photo.title}</h2>
          <p>{photo.description}</p>
          <button className="btn ghost" type="button" onClick={onClose}>Закрыть</button>
        </div>
      </div>
    </div>
  );
}
