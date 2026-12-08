import { Loader2 } from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function LoadingState({ message = 'Loading...', fullPage = false }) {
  const content = (
    <div className="flex flex-col items-center justify-center py-14">
      <div className="relative flex items-center justify-center">
        <div className="p-2 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
          <BrandLogo size={36} />
        </div>
        <Loader2 size={62} className="absolute text-blue-600/35 animate-spin" />
      </div>
      <p className="mt-4 text-sm text-slate-500 font-medium">{message}</p>
    </div>
  );

  if (fullPage) {
    return <div className="flex items-center justify-center min-h-[60vh]">{content}</div>;
  }

  return content;
}
