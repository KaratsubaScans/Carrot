import { ReactNode, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from 'assets/logo/logo.svg';
import './Layout.css';
import useTheme from 'hooks/useTheme';

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useTheme();
  const isReader = pathname.startsWith('/read/');
  useEffect(() => { if (!isReader) window.scrollTo(0, 0); }, [pathname, isReader]);
  return (
    <div>
      {!isReader && (
        <header className="nav">
          <Link to="/" aria-label="Carrot home" className="flex items-center">
            <img src={Logo} alt="" width={48} height={48} />
          </Link>
          <span className="title pl-4">Karatsuba Scan&apos;s Carrot Reader</span>
        </header>
      )}
      <main>{children}</main>
    </div>
  );
}
