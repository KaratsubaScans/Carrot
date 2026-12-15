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
            <Suspense fallback={(
              <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-28" role="status" aria-label="Loading">
                <div className="skeleton h-64" />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
                  {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton aspect-[2/3]" style={{ animationDelay: `${i * 70}ms` }} />)}
                </div>
              </div>
            )}>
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
