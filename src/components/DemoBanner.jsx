import { useState } from "react";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "../demo/accounts";
import { resetDemo } from "../demo/store";
import { departmentLabel } from "../data/constants";
import "./DemoBanner.css";

const ROLE = { admin: "Admin", operator: "Operator", leader: "Leader / SPV", depthead: "Dept. Head" };

export default function DemoBanner() {
  const [open, setOpen] = useState(false);

  function handleReset() {
    if (!confirm("Kembalikan semua data demo ke kondisi awal?")) return;
    resetDemo();
    window.location.reload();
  }

  return (
    <div className="demobanner">
      <div className="demobanner__bar">
        <span className="demobanner__tag">MODE DEMO</span>
        <span className="demobanner__text">
          Data contoh tersimpan di browser Anda saja. Password semua akun: <code>{DEMO_PASSWORD}</code>
        </span>
        <button type="button" className="demobanner__btn" onClick={() => setOpen((o) => !o)}>
          {open ? "Tutup" : "Lihat akun"}
        </button>
        <button type="button" className="demobanner__btn demobanner__btn--ghost" onClick={handleReset}>
          Reset data
        </button>
      </div>
      {open && (
        <div className="demobanner__accounts">
          {DEMO_ACCOUNTS.map((a) => (
            <div key={a.name} className="demobanner__acc">
              <strong>{a.name}</strong>
              <span>{ROLE[a.role]}{a.department ? ` · ${departmentLabel(a.department)}` : ""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
