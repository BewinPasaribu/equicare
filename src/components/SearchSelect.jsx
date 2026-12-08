import { useState, useMemo, useEffect } from "react";
import "./SearchSelect.css";

export default function SearchSelect({
  label, placeholder = "Cari...", options, value, onChange,
  emptyMessage = "Tidak ada hasil", disabled = false, required = false,
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");

  // Lock background scroll while the picker overlay is open, so touch
  // drags always scroll the list itself, never the page underneath it.
  useEffect(() => {
    if (open) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = prevOverflow; };
    }
  }, [open]);

  const filtered = useMemo(() => {
    if (!term.trim()) return options;
    const t = term.toLowerCase();
    return options.filter((o) => o.toLowerCase().includes(t));
  }, [term, options]);

  return (
    <div className="ssel">
      {label && <label className="ssel__label">{label}{required && <span className="ssel__req"> *</span>}</label>}
      <button
        type="button"
        className="ssel__control"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span className={value ? "ssel__value" : "ssel__placeholder"}>
          {value || placeholder}
        </span>
        <span className="ssel__chevron">▼</span>
      </button>

      {open && (
        <div className="ssel__overlay" onClick={() => { setOpen(false); setTerm(""); }}>
          <div className="ssel__modal" onClick={(e) => e.stopPropagation()}>
            <div className="ssel__modalHeader">
              <span>{label || "Pilih"}</span>
              <button type="button" className="ssel__modalClose" onClick={() => { setOpen(false); setTerm(""); }}>✕</button>
            </div>
            <input
              autoFocus
              className="ssel__search"
              type="text"
              placeholder="Ketik untuk mencari..."
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            <div className="ssel__list">
              {filtered.length === 0 && <div className="ssel__empty">{emptyMessage}</div>}
              {filtered.map((opt) => (
                <div
                  key={opt}
                  className={`ssel__option ${opt === value ? "ssel__option--selected" : ""}`}
                  onClick={() => { onChange(opt); setOpen(false); setTerm(""); }}
                >
                  {opt}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
