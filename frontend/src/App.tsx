import { useEffect, useRef } from "react";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import Agents from "./pages/Agents";
import Availability from "./pages/Availability";
import CaseDetailPage from "./pages/CaseDetail";
import Cases from "./pages/Cases";
import Manager from "./pages/Manager";

// After moving to another screen, keyboard focus goes to the page content, so screen readers start there.
function Main() {
  const ref = useRef<HTMLElement>(null);
  const first = useRef(true);
  const { pathname } = useLocation();
  useEffect(() => {
    // Not on the first load, so the "Skip to content" link is still the first Tab stop.
    if (first.current) { first.current = false; return; }
    ref.current?.focus();
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <main id="main" tabIndex={-1} ref={ref}>
      <Routes>
        <Route path="/" element={<Navigate to="/cases" replace />} />
        <Route path="/cases" element={<Cases />} />
        <Route path="/cases/:id" element={<CaseDetailPage />} />
        <Route path="/agents" element={<Agents />} />
        <Route path="/availability" element={<Availability />} />
        <Route path="/manager" element={<Manager />} />
        <Route path="*" element={<div className="state state-empty"><strong>Page not found</strong><span>Use the menu above to pick a screen.</span></div>} />
      </Routes>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">
          <NavLink to="/" className="brand">CaseCompass</NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/cases">Cases</NavLink>
            <NavLink to="/agents">Agents</NavLink>
            <NavLink to="/availability">Availability</NavLink>
            <NavLink to="/manager">Manager view</NavLink>
          </nav>
        </div>
      </header>
      <Main />
    </BrowserRouter>
  );
}
