import Button from "../Button";
import "./ProductCard.css";

export default function ProductCard({ product, onAddToCart }) {
  return (
    <section className="productCard-container">
      <div className="productCard-text">
        <h3>{product.name}</h3>
        <p>{product.description}</p>
      </div>
      {product.image && <img src={product.image} alt={product.name} />}
      
      {/* ДОБАВЬ КОНСОЛЬ ПРЯМО СЮДА ДЛЯ ТЕСТА 👇 */}
      <Button 
        onClick={() => {
          console.log("🔥 КЛИК ПО КНОПКЕ ПРОИЗОШЕЛ!"); 
          console.log("Товар для отправки:", product);
          onAddToCart(product);
        }}
      >
        В корзину
      </Button>
    </section>
  );
}