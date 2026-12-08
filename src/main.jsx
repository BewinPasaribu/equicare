import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./theme.css";
import "./index.css";

async function start() {
  // Mode demo: isi data contoh di browser sebelum aplikasi tampil.
  if (import.meta.env.VITE_DEMO === "true") {
    const { seedDemoIfEmpty } = await import("./demo/seed");
    await seedDemoIfEmpty();
  }
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

start();
