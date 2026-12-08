import "./UI.css";

export function Button({ children, onClick, variant = "primary", type = "button", disabled, full }) {
  return (
    <button
      type={type}
      className={`btn btn--${variant} ${full ? "btn--full" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = "", onClick }) {
  return (
    <div className={`card ${className} ${onClick ? "card--clickable" : ""}`} onClick={onClick}>
      {children}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="pageheader">
      <div>
        {eyebrow && <div className="pageheader__eyebrow">{eyebrow}</div>}
        <h1 className="pageheader__title">{title}</h1>
        {description && <p className="pageheader__desc">{description}</p>}
      </div>
      {actions && <div className="pageheader__actions">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon = "📭", title, description, action }) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <div className="empty__title">{title}</div>
      {description && <div className="empty__desc">{description}</div>}
      {action}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function Spinner() {
  return <div className="spinner" aria-label="Memuat..." />;
}
