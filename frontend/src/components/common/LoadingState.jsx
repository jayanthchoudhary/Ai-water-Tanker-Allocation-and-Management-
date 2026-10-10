import { Loader2 } from 'lucide-react';

export default function LoadingState({ message = 'Loading...', fullPage = false }) {
  const content = (
    <div className="flex flex-col items-center justify-center py-12">
      <Loader2 size={36} className="text-navy-500 animate-spin" />
      <p className="mt-4 text-sm text-gray-500 font-medium">{message}</p>
    </div>
  );

  if (fullPage) {
    return <div className="flex items-center justify-center min-h-[60vh]">{content}</div>;
  }

  return content;
}
