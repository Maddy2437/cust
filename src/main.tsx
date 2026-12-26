import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import App from "@/App";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<App />} />
      <Route
        path="*"
        element={
          <main>
            Page unavailable.{" "}
            <a className="underline" href="/">
              Home
            </a>
          </main>
        }
      />
    </Routes>
  </BrowserRouter>,
);
