import { useStore } from "../../domain/Store";
import PhotoCard from "../PhotoCard/PhotoCard";
import "./PhotoGallery.css";

export default function PhotoGallery() {
  const { state } = useStore();

  return (
    <>
      <h2>Фотогаллерея</h2>
      <div className="photoGallery">
        {(state.photos || []).map((photo) => (
          <PhotoCard key={photo.id} photo={photo} />
        ))}
      </div>
    </>
  );
}
