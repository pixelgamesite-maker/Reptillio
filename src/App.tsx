import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider, captureReferral, useAuth } from "./hooks/useAuth";
import { SoundProvider } from "./hooks/useSound";
import { GameProvider } from "./hooks/useGame";
import { DEMO } from "./lib/supabase";
import { Gecko } from "./components/Gecko";

import Callback from "./pages/Callback";
import Rush from "./pages/Rush";
import Landing from "./pages/Landing";

import "./styles/app.css";

/** "/" — the key art + Connect with X for visitors; the Reptile Rush lobby once signed in. */
function Home() {
  const { signedIn, loading } = useAuth();
  if (loading) return <div className="center-fill full"><Gecko level={3} size={130} animated /></div>;
  return signedIn ? <Rush /> : <Landing />;
}

export default function App() {
  useEffect(() => captureReferral(), []);

  return (
    <SoundProvider>
      <AuthProvider>
        <GameProvider>
          <BrowserRouter>
            {DEMO && <div className="demo-flag">Demo mode · fake data</div>}
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/callback" element={<Callback />} />
              <Route path="/rush" element={<Navigate to="/" replace />} />
              <Route path="/rush/:code" element={<Rush />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </GameProvider>
      </AuthProvider>
    </SoundProvider>
  );
}
