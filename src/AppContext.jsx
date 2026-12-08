import { createContext, useContext, useState } from "react";

const AppCtx = createContext(null);

export function AppProvider({ children }) {
  const [department, setDepartment] = useState(null);
  const [machine, setMachine] = useState(null);

  return (
    <AppCtx.Provider value={{ department, setDepartment, machine, setMachine }}>
      {children}
    </AppCtx.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
