import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
export default function NotFound() {
  return (
    <div className="header flex flex-col items-center justify-center min-h-dvh gap-4 p-6 text-center">
      <Helmet><title>Not found | Carrot Reader</title></Helmet>
      <h1>Sorry, but we could not find what you asked for.</h1>
      <Link to="/" className="underline min-h-11 inline-flex items-center">Return home</Link>
    </div>
  );
}
