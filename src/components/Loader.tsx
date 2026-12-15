import './Loader.css';
export default function Loader({ classProps }: { classProps?: string }) {
  return (
    <div className="loader" role="status" aria-label="Loading">
      <div className={`${classProps || 'w-full h-full'} skeleton min-h-24`} />
    </div>
  );
}
