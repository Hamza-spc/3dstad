"use client";
import { mediaUrl } from "../../lib/media";
import Light from "../light";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  MapPin,
  Orbit,
  Ticket,
} from "lucide-react";
import { profiles, zones } from "../../lib/designs";
import { api, type Fixture } from "../../lib/office";
import { LanguagePicker, LanguageProvider, useLanguage } from "../language";
import Brand from "../brand";
import "../matchday.css";
import "./stadiums.css";

type Venue = (typeof profiles)[number];
const descriptions = [
  "Twelve peaks lift a pale canopy above three seating tiers. This model interprets the proposed tent roof near Casablanca.",
  "Silver ribbons cross the curved facade. Radial roof panels frame a rectangular opening above the red seating tiers.",
  "Ochre corner towers frame four straight stands. Two long canopies shade the blue seats beside the touchlines.",
  "Silver seats spell TANGER across the blue upper stand. Two tiers of glazed suites overlook the touchlines, with open sky behind both goals.",
  "Terraced earth banks surround an open green bowl. The running track sets the front rows farther from the pitch.",
  "Red and white sections line a blue athletics track, with a suspended canopy over the main grandstand.",
];
const note =
  "Independent 3D studies. Seats, gates, prices and matches are illustrative. Follow venue signage on match day.";

function Guide({
  venue,
  fixtures,
  error,
}: {
  venue: Venue;
  fixtures?: Fixture[];
  error: boolean;
}) {
  const { tr, locale, teams } = useLanguage();
  const matches = fixtures?.filter((f) => f.design === venue.design) ?? [];
  const [selected, setSelected] = useState<number>();
  const match = matches.find((f) => f.id === selected) ?? matches[0];
  const number = (n: number) => n.toLocaleString(locale);
  return (
    <>
      <section className="atlasHero">
        <img src={mediaUrl("/venues/" + venue.id + ".webp")} alt={venue.name} />
        <div>
          <span className="atlasCity">
            <MapPin size={15} />
            {tr(venue.city)}
          </span>
          <h1>{venue.name}</h1>
          <p>{tr(descriptions[venue.design - 5])}</p>
          <dl className="atlasStats">
            {[
              [number(venue.capacity), "Model seats"],
              [venue.sections, "Sections"],
              [venue.tiers, "Tiers"],
            ].map(([n, label]) => (
              <div key={label}>
                <dt>{tr(String(label))}</dt>
                <dd>{n}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className="atlasPanels">
        <div>
          <span className="atlasKicker">{tr("Sample fixture")}</span>
          {matches.length > 1 && (
            <select
              aria-label={tr("Select match")}
              value={match.id}
              onChange={(e) => setSelected(+e.target.value)}
            >
              {matches.map((f) => (
                <option value={f.id} key={f.id}>
                  {teams(f)} · {new Date(f.kickoff).toLocaleDateString(locale)}
                </option>
              ))}
            </select>
          )}
          {match ? (
            <>
              <h2>{teams(match)}</h2>
              <p>
                {new Date(match.kickoff).toLocaleString(locale, {
                  dateStyle: "long",
                  timeStyle: "short",
                })}
              </p>
              <div className="atlasChoices">
                <a className="primary" href={"/?fixture=" + match.id}>
                  <Ticket size={18} />
                  {tr(match.open ? "Get tickets" : "Explore stadium")}
                </a>
                <a href={"/?fixture=" + match.id + "&view=exterior"}>
                  <Orbit size={18} />
                  {tr("3D exterior")}
                </a>
              </div>
            </>
          ) : (
            <p>
              {tr(
                error
                  ? "Ticket office unavailable. Try again shortly."
                  : fixtures
                    ? "No upcoming matches."
                    : "Please wait…",
              )}
            </p>
          )}
          <h3>{tr("Finding your seat")}</h3>
          <p>
            {tr(
              "Choose a section and a seat. Select naviguate to follow your route from the gate to your row.",
            )}
          </p>
          <span className="atlasGate">
            {tr("Gate example")} <bdi>{venue.prefix}1-01</bdi>{" "}
            <ChevronRight size={14} /> {tr("Section")} {venue.design * 1000 + 1}
          </span>
        </div>
        <div>
          <span className="atlasKicker">{tr("Pricing zones")}</span>
          <h2>{tr("Seats by zone")}</h2>
          <ul>
            {zones.map((z, i) => (
              <li key={z}>
                <span>
                  {tr(z)}
                  <small>
                    {number(venue.zoneCounts[i])} {tr("seats")}
                  </small>
                </span>
                {match && <bdi>€{match.base + venue.prices[i]}</bdi>}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

function Directory() {
  const { tr, locale } = useLanguage();
  const [slug, choose] = useState("");
  const [fixtures, update] = useState<Fixture[]>();
  const [error, fail] = useState(false);
  const venue = profiles.find((v) => v.id === slug);
  useEffect(() => {
    choose(location.pathname.split("/")[2] || "");
    api<Fixture[]>("catalog")
      .then(update)
      .catch(() => fail(true));
  }, []);
  useEffect(() => {
    if (venue) document.title = venue.name + " · WC 2030 MOROCCO";
  }, [venue, locale]);
  return (
    <main className="atlasPage">
      <nav className="atlasTop">
        <a href="/" aria-label={tr("WC 2030 MOROCCO home")}>
          <Brand />
        </a>
        <div>
          <a href={venue ? "/stadiums" : "/"}>
            <ArrowLeft size={16} />
            {tr(venue ? "All stadiums" : "Back to matches")}
          </a>
          <div className="lightPair"><Light/><LanguagePicker /></div>
        </div>
      </nav>
      {venue ? (
        <Guide venue={venue} fixtures={fixtures} error={error} />
      ) : (
        <>
          <div className="atlasIntro">
            <span className="atlasKicker">{tr("Morocco")} / 2030</span>
            <h1>{tr("Morocco’s stadiums")}</h1>
            <p>
              {tr(
                "Explore six 3D venues, compare prices and see the pitch from your seat.",
              )}
            </p>
          </div>
          <section className="atlasGrid" aria-label={tr("Stadiums")}>
            {profiles.map((v, i) => (
              <a key={v.id} href={"/stadiums/" + v.id}>
                <div className="atlasPhoto">
                  <img
                    src={mediaUrl("/venues/" + v.id + ".webp")}
                    width={1600}
                    height={900}
                    loading={i < 2 ? "eager" : "lazy"}
                    alt=""
                  />
                  <span className="atlasCity">
                    <MapPin size={14} />
                    {tr(v.city)}
                  </span>
                </div>
                <div className="atlasCaption">
                  <div>
                    <h2>{v.name}</h2>
                    <p>
                      {v.capacity.toLocaleString(locale)} {tr("seats")} ·{" "}
                      {v.sections} {tr("sections")}
                    </p>
                  </div>
                  <ArrowUpRight size={20} />
                </div>
              </a>
            ))}
          </section>
        </>
      )}
      <footer>{tr(note)}</footer>
    </main>
  );
}
export default function StadiumsPage() {
  return (
    <LanguageProvider title="Stadiums">
      <Directory />
    </LanguageProvider>
  );
}
