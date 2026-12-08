import { useNavigate } from "react-router-dom";
import { useApp } from "../AppContext";
import { DEPARTMENTS } from "../data/constants";
import "./Home.css";

const DEPT_META = {
  pharma: { icon: "🧪", tint: "teal", desc: "Mixer, filling, granulasi, dan alat produksi Pharma Non Pharma." },
  kosmetik: { icon: "💄", tint: "amber", desc: "Roll mill, mixer, dan alat produksi lini Kosmetik." },
  ipc: { icon: "🔬", tint: "sky", desc: "Alat sampling & in-process control." },
};

export default function Home() {
  const navigate = useNavigate();
  const { setDepartment, setMachine } = useApp();

  const choose = (key) => {
    setDepartment(key);
    setMachine(null);
    navigate("/pilih-mesin");
  };

  return (
    <div>
      <div className="home__hero">
        <h1 className="home__heroTitle">Pilih Departemen</h1>
        <p className="home__heroDesc">Setiap departemen punya daftar alat dan alur pencatatan pemakaian &amp; pembersihan tersendiri.</p>
      </div>
      <div className="depgrid">
        {DEPARTMENTS.map((d) => {
          const meta = DEPT_META[d.key];
          return (
            <button key={d.key} className={`depcard depcard--${meta.tint}`} onClick={() => choose(d.key)}>
              {meta.bg && (
                <span
                  className="depcard__bg"
                  style={{
                    backgroundImage: `url(${meta.bg})`,
                    backgroundSize: "cover",
                    backgroundRepeat: "no-repeat",
                    backgroundPosition: "center",
                    opacity: 0.65,
                  }}
                />
              )}
              <span className="depcard__content">
                <span className="depcard__icon">{meta.icon}</span>
                <span className="depcard__title">{d.label}</span>
                <span className="depcard__desc">{meta.desc}</span>
                <span className="depcard__cta">Pilih mesin →</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
