import { AlertCircle, RefreshCw } from 'lucide-react';

export default function ErrorState({ message = 'Something went wrong.', onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="p-4 bg-red-50 rounded-full mb-4">
        <AlertCircle size={32} className="text-red-400" />
      </div>
      <h3 className="text-base font-semibold text-gray-700">Error</h3>
      <p className="mt-1 text-sm text-gray-500 max-w-sm">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn btn-secondary mt-4">
          <RefreshCw size={14} />
          Try Again
        </button>
      )}
    </div>
  );
}
