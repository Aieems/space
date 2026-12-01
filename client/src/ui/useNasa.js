import { useEffect, useState } from "react";

export function useNasaPhotos(enabled) {
  const [photos, setPhotos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) {
      setPhotos(null);
      return undefined;
    }
    let cancel = false;
    fetch("/api/nasa")
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "NASA API недоступен");
        return body;
      })
      .then((body) => {
        if (cancel) return;
        setPhotos(body.photos || []);
        setError("");
      })
      .catch((err) => {
        if (cancel) return;
        setError(err.message || "NASA API недоступен");
      });
    return () => {
      cancel = true;
    };
  }, [enabled]);

  return { photos, error };
}
