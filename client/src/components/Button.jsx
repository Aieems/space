// Button.jsx
export default function Button({ children, onClick, ...props }) {
  return (
    // Обрати внимание: onClick должен быть здесь, у настоящего тега button!
    <button onClick={onClick} {...props} className="твой-класс-кнопки">
      {children}
    </button>
  );
}