import { createRoot } from "react-dom/client";
import "../app/globals.css";

const path = window.location.pathname;
const screen = /^\/stadiums(?:\/|$)/.test(path)
  ? import("../app/stadiums/page")
  : /^\/(groups|tournament|teams)(?:\/|$)/.test(path)
    ? import("../app/groups/page")
    : /^\/admin(?:\/|$)/.test(path)
      ? import("../app/admin/page")
      : import("../app/page");

screen.then(({ default: Page }) => {
  createRoot(document.getElementById("root")!).render(<Page />);
});
