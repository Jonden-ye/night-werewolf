import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AppBackground, TopBar, ToastProvider } from './components/ui';
import Home from './pages/Home';
import Create from './pages/Create';
import Join from './pages/Join';
import Room from './pages/Room';
import { Roles, Rules } from './pages/Info';
import DevPlay from './pages/DevPlay';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ToastProvider>
      <AppBackground />
      <ScrollToTop />
      <TopBar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/create" element={<Create />} />
        <Route path="/join" element={<Join />} />
        <Route path="/room/:code" element={<Room />} />
        <Route path="/rules" element={<Rules />} />
        <Route path="/roles" element={<Roles />} />
        {/* 本地试玩：页面自身会先检查 /api/health 的 devPlay 开关，正式环境显示“未开启”。 */}
        <Route path="/dev" element={<DevPlay />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </ToastProvider>
  );
}
