import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/lora";
import "@fontsource/iosevka/latin-400.css";
import "@fontsource/iosevka/latin-400-italic.css";
import "@fontsource/iosevka/latin-700.css";
import "@fontsource/iosevka/latin-700-italic.css";
import "@fontsource/ioskeley-mono/latin-400.css";
import "@fontsource/ioskeley-mono/latin-400-italic.css";
import "@fontsource/ioskeley-mono/latin-700.css";
import "@fontsource/ioskeley-mono/latin-700-italic.css";
import "@fontsource-variable/maple-mono";
import "@fontsource-variable/maple-mono/wght-italic.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/prose.css";
import "./styles/wysiwyg.css";
import App from "./App";
import { IS_MAC } from "./lib/platform";

document.documentElement.dataset.platform = IS_MAC ? "mac" : "other";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
