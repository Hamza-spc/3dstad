import {
  Sun,
  Moon,
  Sunset,
  SlidersHorizontal,
  X,
  Users,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  key,
  changeLight,
  lightMode,
  modes,
  type LightMode,
  setGraphics,
  qualityNames,
  qualitySetting,
  type Quality,
  atmosphere,
  soundOn,
} from "../lib/day";
import { useLanguage } from "./language";
import "./light.css";

export default function Light({ design }: { design?: number }) {
  const { lang } = useLanguage();
  const [day, set] = useState(false);
  useEffect(() => {
    function sync() {
      const light = lightMode(design);
      set(light !== "night");
      document.documentElement.dataset.light =
        light === "night" ? "night" : "day";
      document.documentElement.dataset.sunset = String(light === "sunset");
    }
    sync();
    window.addEventListener(key, sync);
    return () => window.removeEventListener(key, sync);
  }, [design]);
  const title = day
    ? { en: "Night mode", fr: "Mode nuit", ar: "الوضع الليلي" }[lang]
    : { en: "Day mode", fr: "Mode jour", ar: "الوضع النهاري" }[lang];
  return (
    <button
      className="lightButton glass round"
      title={title}
      aria-label={title}
      onClick={() => changeLight(!day)}
    >
      {day ? <Moon /> : <Sun />}
    </button>
  );
}

export function Visuals({ design }: { design: number }) {
  const { lang } = useLanguage();
  const t = (en: string, fr: string, ar: string) => ({ en, fr, ar })[lang];
  const modal = useRef<HTMLDialogElement>(null);
  const [ready, mount] = useState(false);
  const [mode, light] = useState<LightMode>("day");
  const [level, quality] = useState<Quality>("auto");
  const [people, crowd] = useState(false);
  const [audio, sound] = useState(false);
  useEffect(() => mount(true), []);
  const title = t("Stadium settings", "Réglages du stade", "إعدادات الملعب");
  const lighting = [
    t("Day", "Jour", "نهار"),
    t("Sunset", "Crépuscule", "غروب"),
    t("Night", "Nuit", "ليل"),
  ];
  const levels = [
    t("Auto", "Auto", "تلقائي"),
    t("Low", "Basse", "منخفضة"),
    t("Medium", "Moyenne", "متوسطة"),
    t("High", "Haute", "عالية"),
    t("Ultra", "Ultra", "فائقة"),
  ];
  return (
    <>
      <button
        aria-label={title}
        title={title}
        className="scenePreferences glass round"
        onClick={() => {
          light(lightMode(design));
          quality(qualitySetting());
          crowd(atmosphere());
          sound(soundOn());
          modal.current?.showModal();
        }}
      >
        <SlidersHorizontal size={18} />
      </button>
      {ready &&
        createPortal(
          <dialog
            className="stadiumSettings"
            ref={modal}
            aria-labelledby="visualHeading"
            onClick={(e) => {
              if (e.target === e.currentTarget) modal.current?.close();
            }}
          >
            <div>
              <div className="visualTitle">
                <h2 id="visualHeading">{title}</h2>
                <button
                  aria-label={t("Close", "Fermer", "إغلاق")}
                  onClick={() => modal.current?.close()}
                >
                  <X size={20} />
                </button>
              </div>
              <h3>{t("Lighting", "Éclairage", "الإضاءة")}</h3>
              <div className="sunOptions">
                {modes.map((value, i) => {
                  const Icon = [Sun, Sunset, Moon][i];
                  return (
                    <button
                      key={value}
                      aria-pressed={value === mode}
                      onClick={() => {
                        changeLight(value);
                        light(value);
                      }}
                    >
                      <Icon size={22} />
                      {lighting[i]}
                    </button>
                  );
                })}
              </div>
              <label className="qualityOption">
                {t("Graphics quality", "Qualité graphique", "جودة الرسومات")}
                <select
                  value={level}
                  onChange={(e) => {
                    quality(e.target.value as Quality);
                    setGraphics("quality", e.target.value);
                  }}
                >
                  {qualityNames.map((v, i) => (
                    <option key={v} value={v}>
                      {levels[i]}
                    </option>
                  ))}
                </select>
              </label>
              <h3>
                {t(
                  "Seat view & walkthrough",
                  "Vue du siège et trajet",
                  "منظر المقعد والمسار",
                )}
              </h3>
              <label className="liveOption">
                <Users size={19} />
                {t(
                  "Matchday atmosphere",
                  "Ambiance de match",
                  "أجواء المباراة",
                )}
                <input
                  type="checkbox"
                  role="switch"
                  checked={people}
                  onChange={(e) => {
                    crowd(e.target.checked);
                    setGraphics("atmosphere", String(e.target.checked));
                  }}
                />
              </label>
              <p>
                {t(
                  "Simulated fans and warm-ups require WebGL. Seat availability stays unchanged.",
                  "Public et échauffement simulés avec WebGL. Les disponibilités ne changent pas.",
                  "تتطلب الجماهير والإحماء محاكاة WebGL. لا يتغير توفر المقاعد.",
                )}
              </p>
              <label className="liveOption">
                <Volume2 size={19} />
                {t("Stadium sound", "Son du stade", "صوت الملعب")}
                <input
                  type="checkbox"
                  role="switch"
                  checked={audio}
                  onChange={(e) => {
                    sound(e.target.checked);
                    setGraphics("sound", String(e.target.checked));
                  }}
                />
              </label>
              <p>
                {t(
                  "Crowd, chants and gate announcements for this tab.",
                  "Public, chants et annonces dans cet onglet.",
                  "صوت الجمهور والهتافات والإعلانات في علامة التبويب هذه.",
                )}
              </p>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
