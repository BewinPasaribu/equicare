import { useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import { getLang, setLang, onLangChange } from "./translator";
import "./LanguageToggle.css";

// Bendera kecil sebagai SVG — emoji bendera tidak tampil di Windows.
function FlagID() {
  return (
    <svg viewBox="0 0 30 20" className="langsel__flag" aria-hidden="true">
      <rect width="30" height="10" fill="#E70011" />
      <rect y="10" width="30" height="10" fill="#FFFFFF" />
    </svg>
  );
}
function FlagEN() {
  return (
    <svg viewBox="0 0 30 20" className="langsel__flag" aria-hidden="true">
      <rect width="30" height="20" fill="#FFFFFF" />
      {[0, 2, 4, 6, 8, 10, 12].map((i) => (
        <rect key={i} y={(i * 20) / 13} width="30" height={20 / 13} fill="#B22234" />
      ))}
      <rect width="13" height={(20 / 13) * 7} fill="#3C3B6E" />
    </svg>
  );
}

const LANGUAGES = [
  { code: "id", label: "Bahasa Indonesia", short: "ID", Flag: FlagID },
  { code: "en", label: "English", short: "EN", Flag: FlagEN },
];

// Pemilih bahasa ID / EN. Isinya tidak ikut diterjemahkan (data-i18n-skip).
export default function LanguageToggle() {
  const [lang, setLocal] = useState(getLang());
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => onLangChange(setLocal), []);

  useEffect(() => {
    if (!open) return undefined;
    function onDown(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];

  return (
    <div className="langsel" ref={ref} data-i18n-skip translate="no">
      <button
        type="button"
        className="langsel__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Bahasa / Language"
        onClick={() => setOpen((o) => !o)}
      >
        <current.Flag />
        <span className="langsel__label">{current.label}</span>
        <span className="langsel__short">{current.short}</span>
        <ChevronDown className={`langsel__chev ${open ? "langsel__chev--open" : ""}`} size={16} />
      </button>

      {open && (
        <ul className="langsel__menu" role="listbox" aria-label="Bahasa / Language">
          {LANGUAGES.map((l) => {
            const active = l.code === lang;
            return (
              <li key={l.code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`langsel__option ${active ? "langsel__option--active" : ""}`}
                  onClick={() => { setLang(l.code); setOpen(false); }}
                >
                  <l.Flag />
                  <span className="langsel__optLabel">{l.label}</span>
                  {active && <Check className="langsel__check" size={16} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
