import React from 'react';

interface MascotSVGProps {
  mood?: 'happy' | 'alert' | 'wave' | 'shy';
  className?: string;
}

export const MascotSVG: React.FC<MascotSVGProps> = ({ mood = 'happy', className = 'w-16 h-16' }) => {
  return (
    <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
      {/* Left arm */}
      {mood !== 'shy' && (
        <path
          d={mood === 'alert' ? 'M22 50L13 43' : 'M22 52L13 58'}
          stroke="#0A58CA"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      )}
      {/* Right arm */}
      {mood !== 'shy' && (
        <path
          d={mood === 'wave' ? 'M74 44L84 32' : 'M74 52L83 58'}
          stroke="#0A58CA"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      )}
      {/* Legs */}
      <path d="M38 78V87M58 78V87" stroke="#0A58CA" strokeWidth="3.5" strokeLinecap="round" />

      {/* Document body */}
      <path
        d="M24 18C24 13.5817 27.5817 10 32 10H57L72 25V72C72 76.4183 68.4183 80 64 80H32C27.5817 80 24 76.4183 24 72V18Z"
        fill="#FFFFFF"
        stroke="#0A58CA"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Folded corner */}
      <path
        d="M57 10V21C57 23.2091 58.7909 25 61 25H72"
        fill="#DBEAFE"
        stroke="#0A58CA"
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* Eyes */}
      {mood === 'alert' ? (
        <>
          <path d="M35 32L43 35" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
          <path d="M61 32L53 35" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
          <circle cx="39" cy="39" r="3" fill="#0F172A" />
          <circle cx="57" cy="39" r="3" fill="#0F172A" />
          <path
            d="M41 48C43.5 46 46 46 48 47.5C50 46 52.5 46 55 48"
            stroke="#0F172A"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </>
      ) : mood === 'shy' ? (
        <>
          {/* Cheeks and cute smile */}
          <circle cx="33" cy="45" r="2.8" fill="#93C5FD" opacity="0.85" />
          <circle cx="63" cy="45" r="2.8" fill="#93C5FD" opacity="0.85" />
          <path
            d="M43 46.5C45.5 49.5 50.5 49.5 53 46.5"
            stroke="#0F172A"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          {/* Left arm & hand covering left eye */}
          <path
            d="M23 51C16 44 20 35 34 36.5"
            stroke="#0A58CA"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <ellipse
            cx="38"
            cy="37.5"
            rx="7"
            ry="5.5"
            fill="#DBEAFE"
            stroke="#0A58CA"
            strokeWidth="3"
          />
          {/* Right arm & hand covering right eye */}
          <path
            d="M73 51C80 44 76 35 62 36.5"
            stroke="#0A58CA"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <ellipse
            cx="58"
            cy="37.5"
            rx="7"
            ry="5.5"
            fill="#DBEAFE"
            stroke="#0A58CA"
            strokeWidth="3"
          />
        </>
      ) : (
        <>
          <circle cx="39" cy="38" r="3.2" fill="#0F172A" />
          <circle cx="57" cy="38" r="3.2" fill="#0F172A" />
          <circle cx="34" cy="43" r="2.5" fill="#93C5FD" opacity="0.7" />
          <circle cx="62" cy="43" r="2.5" fill="#93C5FD" opacity="0.7" />
          <path
            d="M42 45C44.5 49 51.5 49 54 45"
            stroke="#0F172A"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Shield badge on chest */}
      <path
        d="M48 55L38 59V65.5C38 71.2 42.2 76.2 48 77.8C53.8 76.2 58 71.2 58 65.5V59L48 55Z"
        fill="#0A58CA"
      />
      <path
        d="M44.5 66L47 68.5L52 63.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Alert exclamation bubble */}
      {mood === 'alert' && (
        <g>
          <circle cx="75" cy="18" r="9" fill="#F59E0B" />
          <path d="M75 13.5V19" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="75" cy="22.5" r="1.4" fill="#FFFFFF" />
        </g>
      )}
    </svg>
  );
};
