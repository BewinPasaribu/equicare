import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AppProvider } from "./AppContext";
import { AuthProvider } from "./AuthContext";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import MachineSelect from "./pages/MachineSelect";
import MachineHub from "./pages/MachineHub";
import PemakaianForm from "./pages/PemakaianForm";
import PembersihanForm from "./pages/PembersihanForm";
import SessionDetail from "./pages/SessionDetail";
import ActiveSessions from "./pages/ActiveSessions";
import History from "./pages/History";
import ExportPage from "./pages/ExportPage";
import Approval from "./pages/Approval";
import LoginPage from "./pages/LoginPage";
import KelolaPengguna from "./pages/KelolaPengguna";
import LeaderVerification from "./pages/LeaderVerification";
import RiwayatPerubahan from "./pages/RiwayatPerubahan";
import KelolaMesin from "./pages/KelolaMesin";
import KelolaProduk from "./pages/KelolaProduk";

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Layout>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/pilih-mesin" element={<MachineSelect />} />
              <Route path="/mesin" element={<MachineHub />} />
              <Route path="/pemakaian" element={<PemakaianForm />} />
              <Route path="/pembersihan" element={<PembersihanForm />} />
              <Route path="/sesi/:id" element={<SessionDetail />} />
              <Route path="/sesi-aktif" element={<ActiveSessions />} />
              <Route path="/riwayat" element={<History />} />
              <Route path="/export" element={<ExportPage />} />
              <Route path="/persetujuan" element={<Approval />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/kelola-pengguna" element={<KelolaPengguna />} />
              <Route path="/verifikasi-leader" element={<LeaderVerification />} />
              <Route path="/riwayat-perubahan" element={<RiwayatPerubahan />} />
              <Route path="/kelola-mesin" element={<KelolaMesin />} />
              <Route path="/kelola-produk" element={<KelolaProduk />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </AppProvider>
    </AuthProvider>
  );
}
