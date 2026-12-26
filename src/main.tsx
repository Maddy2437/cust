import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "@/App";
import { StoreBoundary } from "@/features/storefront/StoreBoundary";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <StoreBoundary>
      <App />
    </StoreBoundary>
  </BrowserRouter>,
);
