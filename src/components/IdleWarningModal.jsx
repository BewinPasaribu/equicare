import { useAuth } from "../AuthContext";
import { Button } from "./UI";
import "./IdleWarningModal.css";

export default function IdleWarningModal() {
  const { idleWarningSecondsLeft, stayLoggedIn, logout, profile } = useAuth();

  if (idleWarningSecondsLeft === null || !profile) return null;

  return (
    <div className="idlewarn__overlay">
      <div className="idlewarn__modal">
        <div className="idlewarn__icon">⏳</div>
        <h3>Sesi Anda akan berakhir</h3>
        <p>
          Karena tidak ada aktivitas, Anda ({profile.name}) akan otomatis <strong>logout dalam {idleWarningSecondsLeft} detik</strong> — ini untuk menjaga keamanan data di perangkat bersama.
        </p>
        <div className="idlewarn__actions">
          <Button variant="ghost" onClick={logout}>Logout Sekarang</Button>
          <Button onClick={stayLoggedIn}>Tetap Login</Button>
        </div>
      </div>
    </div>
  );
}
