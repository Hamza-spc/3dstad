import { Sun, Moon } from "lucide-react";
import { useEffect, useState } from "react";
import { isDay, changeLight } from "../lib/day";
import { useLanguage } from "./language";
import "./light.css";

export default function Light({ design }: { design?: number }) {
  const { lang } = useLanguage();
  const [day, set] = useState(false);
  useEffect(() => {
    set(isDay(design));
    document.documentElement.dataset.light = isDay(design) ? "day" : "night";
  }, [design]);
  const title = day
    ? { en: "Night mode", fr: "Mode nuit", ar: "الوضع الليلي" }[lang]
    : { en: "Day mode", fr: "Mode jour", ar: "الوضع النهاري" }[lang];
  return (
    <button
      className="lightButton glass round"
      title={title}
      aria-label={title}
      onClick={() => {
        document.documentElement.dataset.light = day ? "night" : "day";
        set(!day);
        changeLight(!day);
      }}
    >
      {day ? <Moon /> : <Sun />}
    </button>
  );
}
