import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/noto-sans-sc/wght.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import { FloatingApp } from "./components/FloatingApp";
import { applyPlatformMarker, isAndroidApp } from "./lib/platform";
import "./styles.css";

applyPlatformMarker();
if (!isAndroidApp()) {
  registerSW({ immediate: true });
}

const isFloatingWindow =
  new URLSearchParams(window.location.search).get("window") === "floating";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isFloatingWindow ? <FloatingApp /> : <App />}
  </StrictMode>
);
