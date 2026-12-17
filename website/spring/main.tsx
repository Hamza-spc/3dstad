import { createRoot } from "react-dom/client";
import "../app/globals.css";

const screen = /^\/groups\/?$/.test(window.location.pathname)
  ? import("../app/groups/page")
  : import("../app/page");

screen.then(({ default: Page }) => {
  createRoot(document.getElementById("root")!).render(<Page />);
});
