import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider, captureReferral, useAuth } from "./hooks/useAuth";
import { SoundProvider } from "./hooks/useSound";
import { GameProvider } from "./hooks/useGame";
import { DEMO } from "./lib/supabase";
import { Gecko } from "./components/Gecko";

import Lab from "./pages/Lab";
import Den from "./pages/Den";
import Callback from "./pages/Callback";
import Rush from "./pages/Rush";
import Landing from "./pages/Landing";

import "./styles/app.css";

/** "/" — the key art + Connect with X for visitors; the Lab once signed in. */
function Home() {
  const { signedIn, loading } = useAuth();
  if (loading) return <div className="center-fill full"><Gecko level={1} size={130} animated /></div>;
  return signedIn ? <Lab /> : <Landing />;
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
              <Route path="/den" element={<Den />} />
              <Route path="/lab" element={<Navigate to="/" replace />} />
              <Route path="/rush" element={<Rush />} />
              <Route path="/rush/:code" element={<Rush />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </GameProvider>
      </AuthProvider>
    </SoundProvider>
  );
}
