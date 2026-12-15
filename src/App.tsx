import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import Layout from './components/Layout';
import Home from 'pages/Home';
import NotFound from 'pages/NotFound';
import ErrorBoundary from 'components/ErrorBoundary';
const Reader = lazy(() => import('pages/Reader'));
const Manga = lazy(() => import('pages/Manga'));

export default function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <Layout>
          <ErrorBoundary>
            <Suspense fallback={<p className="regular p-6 pt-28" role="status">Loading…</p>}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/read/:mangafile/:chapter/:page" element={<Reader />} />
                <Route path="/manga/:mangafile" element={<Manga />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </Layout>
      </BrowserRouter>
    </HelmetProvider>
  );
}
