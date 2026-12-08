import "./DateTimeField.css";

export function DateField({ label, value, onChange, required }) {
  return (
    <div className="dtfield">
      <label className="dtfield__label">{label}{required && <span className="dtfield__req"> *</span>}</label>
      <input
        type="date"
        className="dtfield__input"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function TimeField({ label, value, onChange, required, disabledHours, disabledMinutes, disabledNote }) {
  const [hh, mm] = (value || "").split(":");

  const setPart = (part) => (v) => {
    const h = part === "h" ? v : (hh || "00");
    const m = part === "m" ? v : (mm || "00");
    onChange(`${h}:${m}`);
  };

  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

  // Pilihan yang tidak boleh dipakai ditampilkan tapi dinonaktifkan — bukan
  // disembunyikan. Kalau opsinya hilang begitu saja, operator bingung kenapa
  // jamnya tidak ada; dengan ditandai "dipakai" alasannya langsung terlihat.
  const blockedH = disabledHours || new Set();
  const blockedM = disabledMinutes || new Set();

  return (
    <div className="dtfield">
      <label className="dtfield__label">{label}{required && <span className="dtfield__req"> *</span>}</label>
      <div className="dtfield__timerow">
        <select className="dtfield__input dtfield__timeselect" value={hh || ""} onChange={(e) => setPart("h")(e.target.value)}>
          <option value="" disabled>Jam</option>
          {hours.map((h) => (
            <option key={h} value={h} disabled={blockedH.has(h)}>
              {blockedH.has(h) ? `${h} — dipakai` : h}
            </option>
          ))}
        </select>
        <span className="dtfield__colon">:</span>
        <select className="dtfield__input dtfield__timeselect" value={mm || ""} onChange={(e) => setPart("m")(e.target.value)}>
          <option value="" disabled>Menit</option>
          {minutes.map((m) => (
            <option key={m} value={m} disabled={blockedM.has(m)}>
              {blockedM.has(m) ? `${m} — dipakai` : m}
            </option>
          ))}
        </select>
      </div>
      {disabledNote && (blockedH.size > 0 || blockedM.size > 0) && (
        <div className="dtfield__note">{disabledNote}</div>
      )}
    </div>
  );
}
