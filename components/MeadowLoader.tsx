import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';

const LIGHT_LOGO_URL = '/assets/aistudio/Meadow_Full_Logo_a6cde55f.png';
const DARK_LOGO_URL = '/assets/aistudio/Meadow_Full_Logo__White__51de8500.png';

interface MeadowLoaderProps {
  fullScreen?: boolean;
  theme?: 'light' | 'dark';
  text?: string;
  className?: string;
}

const MeadowLoader: React.FC<MeadowLoaderProps> = ({
  fullScreen = true,
  theme = 'light',
  text = 'Loading...',
  className = '',
}) => {
  const [visibleChars, setVisibleChars] = useState(0);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;

    if (visibleChars < text.length) {
      timeoutId = setTimeout(() => {
        setVisibleChars((prev) => prev + 1);
      }, 115);
    } else {
      timeoutId = setTimeout(() => {
        setVisibleChars(0);
      }, 950);
    }

    return () => clearTimeout(timeoutId);
  }, [visibleChars, text]);

  const isDark = theme === 'dark';
  const containerBase = fullScreen
    ? `min-h-screen w-full flex flex-col items-center justify-center px-6 ${isDark ? 'bg-[#050607]' : 'bg-white'}`
    : 'w-full py-20 flex flex-col items-center justify-center px-6';

  return (
    <div className={`${containerBase} font-sans ${className}`}>
      <div
        className={`flex items-center justify-center overflow-hidden ${
          fullScreen
            ? 'w-[260px] sm:w-[300px] md:w-[340px] h-[86px] sm:h-[98px] md:h-[110px]'
            : 'w-[210px] sm:w-[250px] h-[70px] sm:h-[82px]'
        }`}
      >
        <motion.img
          src={isDark ? DARK_LOGO_URL : LIGHT_LOGO_URL}
          alt="Meadow Computer"
          className="w-full h-auto max-w-none object-contain select-none"
          animate={{ opacity: [1, 0.22, 1] }}
          transition={{
            duration: 2.2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      </div>

      <div
        className={`mt-4 h-6 inline-flex items-center justify-center font-sans font-normal tracking-wide ${
          fullScreen ? 'text-base' : 'text-sm'
        } ${isDark ? 'text-slate-300' : 'text-slate-500'}`}
        aria-live="polite"
      >
        <span className="font-sans font-normal">{text.slice(0, visibleChars)}</span>
        <motion.span
          aria-hidden="true"
          className="ml-0.5 inline-block w-[1.5px] h-4 align-middle bg-slate-400"
          animate={{ opacity: [1, 0, 1] }}
          transition={{
            duration: 0.75,
            repeat: Infinity,
            ease: 'linear',
          }}
        />
      </div>
    </div>
  );
};

export default MeadowLoader;
