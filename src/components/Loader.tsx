import './Loader.css';
export default function Loader({ classProps }: { classProps?: string }) {
  return (
    <div className="loader" role="status" aria-label="Loading">
      <div className={`${classProps || 'w-full h-full'} animate-pulse`}>
        <div className="bg-gray-300/60 rounded-3xl w-full h-full min-h-24" />
      </div>
    </div>
  );
}
