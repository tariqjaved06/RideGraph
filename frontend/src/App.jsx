import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { SystemProvider, useRoute, useSystem } from './store.jsx';
import { getLenis, startLenis } from './lenis.js';
import Nav from './components/Nav.jsx';
import Footer from './components/Footer.jsx';
import Toast from './components/Toast.jsx';
import HomePage from './pages/HomePage.jsx';
import RidePage from './pages/RidePage.jsx';
import DriverPage from './pages/DriverPage.jsx';
import JoinPage from './pages/JoinPage.jsx';
import DispatchPage from './pages/DispatchPage.jsx';
import AdminPage from './pages/AdminPage.jsx';

const PAGES = {
  '/': HomePage,
  '/passenger': RidePage,
  '/drive': DriverPage,
  '/join': JoinPage,
  '/dispatch': DispatchPage,
  '/admin': AdminPage,
};

function PageWrap({ children }) {
  const ref = useRef(null);
  useGSAP(() => {
    gsap.fromTo(ref.current, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', clearProps: 'transform' });
  });
  return (
    <main className="page" ref={ref}>
      {children}
    </main>
  );
}

function Shell() {
  const currentRoute = useRoute();
  const route = currentRoute === '/ride' ? '/passenger' : currentRoute;
  const { toast } = useSystem();
  const Page = PAGES[route] || HomePage;

  useEffect(() => startLenis(), []);
  useEffect(() => {
    getLenis()?.scrollTo(0, { immediate: true });
    window.scrollTo(0, 0);
    const id = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [route]);

  return (
    <>
      <Nav route={route} />
      <PageWrap key={route}>
        {(route === '/admin' || route === '/dispatch') && (
          <nav className="operations-nav" aria-label="Admin and dispatch">
            <a className={`btn ${route === '/admin' ? 'btn-primary' : 'btn-ghost'}`} href="#/admin" aria-current={route === '/admin' ? 'page' : undefined}>Records and blocked drivers</a>
            <a className={`btn ${route === '/dispatch' ? 'btn-primary' : 'btn-ghost'}`} href="#/dispatch" aria-current={route === '/dispatch' ? 'page' : undefined}>Live dispatch</a>
          </nav>
        )}
        <Page />
      </PageWrap>
      <Footer />
      <Toast toast={toast} />
    </>
  );
}

export default function App() {
  return (
    <SystemProvider>
      <Shell />
    </SystemProvider>
  );
}
