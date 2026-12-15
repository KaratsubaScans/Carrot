import { SelectHTMLAttributes } from 'react';

/** Native select, custom-styled: appearance-none + chevron overlay.
 *  Keeps native semantics, keyboard support and the mobile picker. */
export default function Select({ className = '', wrapClassName = '', children, ...props }:
  SelectHTMLAttributes<HTMLSelectElement> & { wrapClassName?: string }) {
  return (
    <span className={`select-wrap ${wrapClassName}`}>
      <select className={`dropdown ${className}`} {...props}>{children}</select>
      <svg className="select-chevron" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5 7.5 10 12.5 15 7.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
