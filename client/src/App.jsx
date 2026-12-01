import { StoreProvider } from "./domain/Store";
import { Shell } from "./ui/Shell";
import "./ui/hub.css";

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
