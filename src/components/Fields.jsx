import "./Fields.css";

export function TextField({ label, value, onChange, placeholder, required, error, hint, uppercase = false, autoComplete = "off" }) {
  return (
    <div className="field">
      <label className="field__label">{label}{required && <span className="field__req"> *</span>}</label>
      <input
        type="text"
        className={`field__input ${error ? "field__input--error" : ""}`}
        style={uppercase ? { textTransform: "uppercase" } : undefined}
        value={value || ""}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && !error && <span className="field__hint">{hint}</span>}
      {error && <span className="field__error">⚠ {error}</span>}
    </div>
  );
}

export function TextAreaField({ label, value, onChange, placeholder }) {
  return (
    <div className="field">
      <label className="field__label">{label}</label>
      <textarea
        className="field__input field__textarea"
        value={value || ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
      />
    </div>
  );
}

export function MsTmsField({ label, value, onChange }) {
  return (
    <div className="field">
      <label className="field__label">{label}</label>
      <div className="mstms">
        <button
          type="button"
          className={`mstms__opt mstms__opt--ms ${value === "MS" ? "mstms__opt--active" : ""}`}
          onClick={() => onChange("MS")}
        >
          MS
        </button>
        <button
          type="button"
          className={`mstms__opt mstms__opt--tms ${value === "TMS" ? "mstms__opt--active" : ""}`}
          onClick={() => onChange("TMS")}
        >
          TMS
        </button>
      </div>
    </div>
  );
}
