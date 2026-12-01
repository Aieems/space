import "./menu.css";

function Menu({ cartCount, onCartClick }) { // ← добавили onCartClick
  return (
    <div className="menu-container">
      <ul className="menu">
        <li>
          <a href="#header">
            <img className="logo" src="/logo.png" alt="Логотип" />
          </a>
        </li>
        <li>
          <a href="#news-section">новости</a>
        </li>
        <li>
          <a href="#">календарь Nasa</a>
        </li>
        <li>
          <a href="#">фотогаллерея</a>
        </li>
        <li>
          <a href="#">магазин</a>
        </li>
      </ul>
      <div className="icons">
  <span>{cartCount}</span>
  <img 
    src="/basket.svg" 
    alt="Корзина" 
    onClick={() => {
      console.log("🔥 КЛИК ПО КОРЗИНЕ!");
      console.log("onCartClick передан?", onCartClick);
      if (onCartClick) {
        onCartClick();
      }
    }}
    style={{ cursor: "pointer" }}
  />
  <img src="/account.svg" alt="Аккаунт" />
</div>
    </div>
  );
}

export default Menu;