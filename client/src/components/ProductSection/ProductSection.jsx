import ProductCard from "../ProductCard/ProductCard";
import { useStore } from "../../domain/Store";
import "./ProductSection.css";

export default function ProductSection({ onAddToCart }) {
  const { state } = useStore();
  const products = (state.products || []).filter((item) => item.status === "published");

  return (
    <section className="productSection">
      <h2>Магазин</h2>
      {products.map((product) => (
        <ProductCard key={product.id} product={product} onAddToCart={onAddToCart} />
      ))}
    </section>
  );
}
