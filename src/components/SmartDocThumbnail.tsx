import React from 'react';
import { FileText } from 'lucide-react';
import { useDocPreview } from '../utils/docPreview';

interface SmartDocThumbnailProps {
  src?: string;
  alt: string;
  variant: 'card' | 'list' | 'search';
  children?: React.ReactNode;
}

export const SmartDocThumbnail: React.FC<SmartDocThumbnailProps> = React.memo(
  ({ src, alt, variant, children }) => {
    const { displaySrc, isLandscape } = useDocPreview(src);

    if (variant === 'card') {
      return (
        <div
          className={`relative w-full bg-sky-50/90 dark:bg-slate-800/90 flex items-center justify-center overflow-hidden transition-[height,aspect-ratio] duration-200 ${
            isLandscape ? 'aspect-[16/10] p-2.5 sm:p-3' : 'h-52 p-2.5'
          }`}
        >
          {displaySrc ? (
            <img
              src={displaySrc}
              alt={alt}
              loading="lazy"
              decoding="async"
              className="max-h-full max-w-full w-auto h-auto object-contain rounded-xl shadow-xs group-hover:scale-[1.02] transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-sky-600">
              <FileText className="w-10 h-10" />
            </div>
          )}
          {children}
        </div>
      );
    }

    if (variant === 'search') {
      return (
        <div
          className={`rounded-xl bg-sky-50/90 dark:bg-slate-800/90 p-1 flex items-center justify-center shrink-0 border border-sky-200/60 dark:border-slate-700/50 transition-all duration-200 overflow-hidden ${
            isLandscape ? 'h-12 w-[74px]' : 'h-12 w-10'
          }`}
        >
          {displaySrc ? (
            <img
              src={displaySrc}
              alt={alt}
              loading="lazy"
              decoding="async"
              className={`rounded-md ${
                isLandscape ? 'w-full h-full object-contain' : 'max-h-full max-w-full object-contain'
              }`}
            />
          ) : (
            <FileText className="w-5 h-5 text-sky-600" />
          )}
        </div>
      );
    }

    // variant === 'list' (used on Beranda "Terbaru" and Brankas List view)
    return (
      <div
        className={`rounded-2xl overflow-hidden bg-sky-50/90 dark:bg-slate-800/90 border border-sky-200/70 dark:border-slate-700/50 p-1 flex items-center justify-center shrink-0 transition-all duration-200 ${
          isLandscape ? 'h-[56px] w-[88px] sm:h-[60px] sm:w-[96px]' : 'h-[56px] w-12 sm:h-[60px] sm:w-12'
        }`}
      >
        {displaySrc ? (
          <img
            src={displaySrc}
            alt={alt}
            loading="lazy"
            decoding="async"
            className={`rounded-lg ${
              isLandscape ? 'w-full h-full object-contain' : 'max-h-full max-w-full object-contain'
            }`}
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-sky-600">
            <FileText className="w-6 h-6" />
          </div>
        )}
      </div>
    );
  }
);
