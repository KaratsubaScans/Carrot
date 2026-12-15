import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Logo from 'assets/logo/logo.svg';
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <Helmet><title>Not found | KaratsubaScans</title><meta name="robots" content="noindex, follow" /></Helmet>
      <img src={Logo} alt="" width={96} height={96} style={{ animation: 'float-slow 5s ease-in-out infinite' }} />
      <p className="eyebrow">404</p>
      <h1 className="heading" style={{ fontSize: 'clamp(1.6rem, 4vw, 2.4rem)' }}>Sorry, but we could not find what you asked for.</h1>
      <Link to="/" className="btn btn-accent">Return home</Link>
    </div>
  );
}
