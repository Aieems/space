import "./Cart.css";

export default function Cart({ cart, onClose, onRemove }) {
  // cart - массив товаров (приходит из App)
  // onClose - функция закрытия корзины
  // onRemove - функция удаления товара

  return (
    <div className="cart-overlay" onClick={onClose}>
      <div className="cart-container" onClick={(e) => e.stopPropagation()}>
        {/* Заголовок корзины */}
        <div className="cart-header">
          <h2>Корзина</h2>
          <button className="cart-close" onClick={onClose}></button>
        </div>

        {/* Список товаров */}
        <div className="cart-items">
          {cart.length === 0 ? (
            <p className="cart-empty">Корзина пуста</p>
          ) : (
            cart.map((product, index) => (
              <div key={index} className="cart-item">
                <img src={product.image} alt={product.name} className="cart-item-img" />
                <div className="cart-item-info">
                  <h3>{product.name}</h3>
                  <p>{product.description}</p>
                </div>
                <button 
                  className="cart-item-remove"
                  onClick={() => onRemove(index)}
                >
                  Удалить
                </button>
              </div>
            ))
          )}
        </div>

        {/* Итого */}
        {cart.length > 0 && (
          <div className="cart-footer">
            <p>Всего товаров: {cart.length}</p>
            <button className="cart-checkout">Оформить заказ</button>
          </div>
        )}
      </div>
    </div>
  );
}