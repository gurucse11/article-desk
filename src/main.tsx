import { createRoot } from "react-dom/client";
import "@fontsource-variable/libre-franklin";
import "@fontsource-variable/stix-two-text";
import "@fontsource-variable/stix-two-text/wght-italic.css";
import "katex/dist/katex.min.css";
import "./styles.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<App />);
