import { createContext, useContext, useEffect, useRef, useState } from "react";
import { watchAuthState, getUserProfileByUid, logout as doLogout } from "./services/authService";

const AuthCtx = createContext(null);

// Auto-logout after this long with zero activity (mouse, keyboard, touch,
// scroll) — this is what makes "Attributable" actually hold up: on a
// shared device, nobody should be able to keep submitting/signing forms
// under someone else's still-logged-in session just because they forgot
// to log out.
const IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes
const WARNING_BEFORE_MS = 60 * 1000; // show a 60-second warning first

const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"];

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(undefined); // undefined = still checking
  const [profile, setProfile] = useState(null); // { id, name, role, department, ... }
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [idleWarningSecondsLeft, setIdleWarningSecondsLeft] = useState(null); // null = no warning showing

  const warnTimerRef = useRef(null);
  const logoutTimerRef = useRef(null);
  const countdownIntervalRef = useRef(null);

  useEffect(() => {
    const unsub = watchAuthState(async (user) => {
      setFirebaseUser(user || null);
      if (user) {
        setLoadingProfile(true);
        const p = await getUserProfileByUid(user.uid).catch(() => null);
        setProfile(p);
        setLoadingProfile(false);
      } else {
        setProfile(null);
      }
    });
    return unsub;
  }, []);

  async function logout() {
    clearIdleTimers();
    setIdleWarningSecondsLeft(null);
    await doLogout();
    setProfile(null);
  }

  function clearIdleTimers() {
    if (warnTimerRef.current) clearTimeout(warnTimerRef.current);
    if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
  }

  function startIdleCountdown() {
    let secondsLeft = Math.round(WARNING_BEFORE_MS / 1000);
    setIdleWarningSecondsLeft(secondsLeft);
    countdownIntervalRef.current = setInterval(() => {
      secondsLeft -= 1;
      setIdleWarningSecondsLeft(secondsLeft);
      if (secondsLeft <= 0) clearInterval(countdownIntervalRef.current);
    }, 1000);
  }

  function resetIdleTimer() {
    clearIdleTimers();
    setIdleWarningSecondsLeft(null);
    warnTimerRef.current = setTimeout(startIdleCountdown, IDLE_TIMEOUT_MS - WARNING_BEFORE_MS);
    logoutTimerRef.current = setTimeout(() => {
      logout();
    }, IDLE_TIMEOUT_MS);
  }

  // "I'm still here" — called by the warning modal's button, or by any
  // fresh activity once the warning is already showing.
  function stayLoggedIn() {
    resetIdleTimer();
  }

  useEffect(() => {
    if (!profile) {
      clearIdleTimers();
      setIdleWarningSecondsLeft(null);
      return;
    }
    resetIdleTimer();
    const onActivity = () => {
      // While the warning is showing, only an explicit "Tetap Login" click
      // dismisses it — passive mouse movement shouldn't silently cancel a
      // warning the person may not have consciously noticed yet.
      if (idleWarningSecondsLeft !== null) return;
      resetIdleTimer();
    };
    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, onActivity));
    return () => {
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
      clearIdleTimers();
    };
    // eslint-disable-next-line
  }, [profile]);

  const ready = firebaseUser !== undefined && !loadingProfile;

  return (
    <AuthCtx.Provider value={{ firebaseUser, profile, ready, logout, idleWarningSecondsLeft, stayLoggedIn }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
