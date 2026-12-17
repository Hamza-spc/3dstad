"use client";

import { useLanguage, LanguageProvider, LanguagePicker } from "../language";
import { ChevronLeft, Trophy } from "lucide-react";
import Brand from "../brand";
import "../matchday.css";
import "./groups.css";

const groups = [
  ["Morocco", "Brazil", "Switzerland", "Ghana"],
  ["Argentina", "Denmark", "Egypt", "New Zealand"],
  ["France", "Colombia", "South Korea", "Tunisia"],
  ["Spain", "Uruguay", "Saudi Arabia", "South Africa"],
  ["England", "Japan", "Nigeria", "Costa Rica"],
  ["Portugal", "Croatia", "Australia", "Cameroon"],
  ["Netherlands", "Mexico", "Algeria", "Iraq"],
  ["Germany", "Senegal", "Canada", "Uzbekistan"],
  ["Belgium", "Ecuador", "Qatar", "Jamaica"],
  ["Italy", "Ivory Coast", "Iran", "Panama"],
  ["United States", "Austria", "Paraguay", "China"],
  ["Turkey", "Norway", "Chile", "Honduras"],
];

const flags: Record<string, string> = {
  Morocco: "🇲🇦", Brazil: "🇧🇷", Switzerland: "🇨🇭", Ghana: "🇬🇭",
  Argentina: "🇦🇷", Denmark: "🇩🇰", Egypt: "🇪🇬", "New Zealand": "🇳🇿",
  France: "🇫🇷", Colombia: "🇨🇴", "South Korea": "🇰🇷", Tunisia: "🇹🇳",
  Spain: "🇪🇸", Uruguay: "🇺🇾", "Saudi Arabia": "🇸🇦", "South Africa": "🇿🇦",
  England: "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}", Japan: "🇯🇵", Nigeria: "🇳🇬", "Costa Rica": "🇨🇷",
  Portugal: "🇵🇹", Croatia: "🇭🇷", Australia: "🇦🇺", Cameroon: "🇨🇲",
  Netherlands: "🇳🇱", Mexico: "🇲🇽", Algeria: "🇩🇿", Iraq: "🇮🇶",
  Germany: "🇩🇪", Senegal: "🇸🇳", Canada: "🇨🇦", Uzbekistan: "🇺🇿",
  Belgium: "🇧🇪", Ecuador: "🇪🇨", Qatar: "🇶🇦", Jamaica: "🇯🇲",
  Italy: "🇮🇹", "Ivory Coast": "🇨🇮", Iran: "🇮🇷", Panama: "🇵🇦",
  "United States": "🇺🇸", Austria: "🇦🇹", Paraguay: "🇵🇾", China: "🇨🇳",
  Turkey: "🇹🇷", Norway: "🇳🇴", Chile: "🇨🇱", Honduras: "🇭🇳",
};

function Content() {
  const { tr } = useLanguage();
  return (
    <main className="groupsPage">
      <header className="groupsNav">
        <a className="groupsBack" href="/" aria-label={tr("Back to the stadium")}>
          <ChevronLeft size={19} /> <Brand />
        </a>
        <LanguagePicker />
      </header>
      <section className="groupsHero">
        <span className="groupsEyebrow"><Trophy size={15} /> {tr("2030 · SAMPLE DRAW")}</span>
        <h1>{tr("World Cup groups")}</h1>
        <p>{tr("48 teams · 12 groups · 4 teams per group")}</p>
      </section>
      <section className="groupsGrid" aria-label={tr("World Cup groups")}>
        {groups.map((teams, index) => (
          <article className="groupCard" key={index}>
            <h2><span>{tr("GROUP")}</span> {String.fromCharCode(65 + index)}</h2>
            <ol>{teams.map((team, i) => <li key={team}>
              <span className="groupSeed">0{i + 1}</span>
              <span className="teamFlag" aria-hidden="true">{flags[team]}</span>
              <span className="teamName">{tr(team)}</span>
            </li>)}</ol>
          </article>
        ))}
      </section>
      <footer className="groupsFooter">{tr("This fictional draw is for the demo.")}</footer>
    </main>
  );
}

export default function GroupsPage() {
  return <LanguageProvider title="World Cup groups"><Content /></LanguageProvider>;
}
