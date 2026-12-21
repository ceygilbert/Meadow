import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Facebook, 
  Instagram, 
  ArrowRight,
  MessageCircle,
  ExternalLink,
  Check,
  Loader2
} from 'lucide-react';
import { useFooterConfig } from '../lib/footerConfig';
import { submitNewsletterSubscription } from '../services/inboxService';

const RED_LOGO_URL = "/assets/aistudio/Meadow_Full_Logo_a6cde55f.png";
const WHITE_LOGO_URL = "/assets/aistudio/Meadow_Full_Logo_a6cde55f.png";

interface FooterProps {
  theme?: 'light' | 'dark';
  className?: string;
}

const Footer: React.FC<FooterProps> = ({ theme = 'light', className = '' }) => {
  const isDark = theme === 'dark';
  const { config } = useFooterConfig();
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [submittingNewsletter, setSubmittingNewsletter] = useState(false);
  const [newsletterSuccess, setNewsletterSuccess] = useState(false);
  const [newsletterError, setNewsletterError] = useState<string | null>(null);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || submittingNewsletter) return;
    setNewsletterError(null);
    setSubmittingNewsletter(true);
    try {
      const result = await submitNewsletterSubscription(newsletterEmail, window.location.pathname || 'Footer');
      if (result.success) {
        setNewsletterSuccess(true);
        setNewsletterEmail('');
        setTimeout(() => setNewsletterSuccess(false), 5000);
      } else {
        setNewsletterError(result.error || 'Failed to subscribe');
      }
    } catch {
      setNewsletterError('Failed to subscribe');
    } finally {
      setSubmittingNewsletter(false);
    }
  };

  const formattedCopyright = (config.copyrightText || "© {year} Meadow IT — ALL RIGHTS RESERVED")
    .replace('{year}', new Date().getFullYear().toString());

  const visibleColumns = (config.columns || []).filter(c => c.isVisible !== false);

  return (
    <footer className={`pt-14 pb-8 border-t font-sans transition-colors relative z-20 ${
      isDark 
        ? 'bg-[#050607] border-white/10 text-white' 
        : 'bg-[#F9FAFB] border-slate-100 text-slate-900'
    } ${className}`}>
      <div className="max-w-[1440px] mx-auto px-4 md:px-10">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-10 mb-10">
          
          {/* Column 1: Logo & Description & Payments & Logistics */}
          <div className="col-span-1 lg:col-span-1">
            <Link to="/">
              <img 
                src={isDark ? WHITE_LOGO_URL : RED_LOGO_URL} 
                className={isDark ? 'h-32 w-auto mb-6 object-contain brightness-0 invert opacity-90 hover:opacity-100 transition-opacity' : 'h-32 w-auto mb-6 object-contain'} 
                alt="Meadow" 
              />
            </Link>
            <p className={`text-xs font-medium leading-relaxed max-w-xs mb-8 ${isDark ? 'text-white/80' : 'text-slate-500'}`}>
              {config.description}
            </p>
            
            <div className="space-y-6">
              <div>
                <h4 className={`text-[11px] font-black uppercase tracking-[0.3em] mb-3 text-left ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {config.paymentTitle || "Payment Method"}
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <img 
                    src="/assets/icons/fpx.svg" 
                    className="w-[42px] h-auto object-contain rounded-[4px] shadow-2xs hover:opacity-95 transition-opacity" 
                    alt="FPX" 
                    draggable={false}
                  />
                  <img 
                    src="/assets/icons/master.svg" 
                    className="w-[42px] h-auto object-contain rounded-[4px] shadow-2xs hover:opacity-95 transition-opacity" 
                    alt="Mastercard" 
                    draggable={false}
                  />
                  <img 
                    src="/assets/icons/visa.svg" 
                    className="w-[42px] h-auto object-contain rounded-[4px] shadow-2xs hover:opacity-95 transition-opacity" 
                    alt="VISA" 
                    draggable={false}
                  />
                </div>
              </div>

              <div>
                <h4 className={`text-[11px] font-black uppercase tracking-[0.3em] mb-3 text-left ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {config.logisticTitle || "Logistic Services"}
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <img 
                    src="/assets/icons/gdex.svg" 
                    className="w-[42px] h-auto object-contain rounded-[4px] shadow-2xs hover:opacity-95 transition-opacity" 
                    alt="GDEX" 
                    draggable={false}
                  />
                  <img 
                    src="/assets/icons/poslaju.svg" 
                    className="w-[42px] h-auto object-contain rounded-[4px] shadow-2xs hover:opacity-95 transition-opacity" 
                    alt="POS Laju" 
                    draggable={false}
                  />
                  <img 
                    src="/assets/icons/lalamove.svg" 
                    className="w-[42px] h-auto object-contain rounded-[4px] shadow-2xs hover:opacity-95 transition-opacity" 
                    alt="Lalamove" 
                    draggable={false}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Dynamic Navigation Columns (Re-orderable, Editable, Add/Delete items) */}
          {visibleColumns.map((col) => {
            const visibleItems = (col.items || []).filter(item => item.isVisible !== false);
            return (
              <div key={col.id} className="space-y-6">
                <h4 className={`text-[11px] font-black uppercase tracking-[0.3em] ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {col.title}
                </h4>
                <ul className="space-y-3.5">
                  {visibleItems.map((item) => {
                    const isUnclickable =
                      item.id === 's-1' ||
                      item.id === 'sp-2' ||
                      item.name?.trim().toLowerCase() === 'build your own pc' ||
                      item.name?.trim().toLowerCase() === 'warranty' ||
                      !item.url ||
                      item.url === '#';
                    const isExternal = item.url.startsWith('http://') || item.url.startsWith('https://') || item.url.startsWith('//');
                    const linkClasses = `text-xs uppercase tracking-widest font-semibold transition-colors inline-flex items-center gap-1 ${
                      isDark ? 'text-white/80 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                    }`;

                    return (
                      <li key={item.id}>
                        {isUnclickable ? (
                          <span className={`text-xs uppercase tracking-widest font-semibold inline-flex items-center gap-1 cursor-default select-none ${
                            isDark ? 'text-white/80' : 'text-slate-600'
                          }`}>
                            {item.name}
                          </span>
                        ) : isExternal ? (
                          <a 
                            href={item.url} 
                            target={item.openInNewTab !== false ? "_blank" : undefined}
                            rel="noopener noreferrer" 
                            className={linkClasses}
                          >
                            <span>{item.name}</span>
                            <ExternalLink size={10} className="opacity-60" />
                          </a>
                        ) : (
                          <Link 
                            to={item.url} 
                            target={item.openInNewTab ? "_blank" : undefined}
                            className={linkClasses}
                          >
                            {item.name}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}

          {/* Newsletter & Social Media Column */}
          <div>
            <h4 className={`text-[11px] font-black uppercase tracking-[0.3em] mb-6 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {config.newsletterTitle || "Newsletter"}
            </h4>
            <p className={`text-xs font-medium mb-4 ${isDark ? 'text-white/80' : 'text-slate-500'}`}>
              {config.newsletterText}
            </p>
            <form className="flex gap-2 mb-3" onSubmit={handleNewsletterSubmit}>
              <input 
                type="email" 
                required
                placeholder="Email address" 
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                className={`flex-1 rounded-xl px-4 py-3 text-xs outline-none transition-colors ${
                  isDark 
                    ? 'bg-white/10 border border-white/20 text-white placeholder:text-white/50 focus:border-white focus:bg-white/15' 
                    : 'bg-white border border-slate-200 text-slate-900 focus:border-slate-900'
                }`} 
              />
              <button 
                disabled={submittingNewsletter}
                className={`p-3 rounded-xl transition-all cursor-pointer disabled:opacity-50 ${
                  newsletterSuccess
                    ? 'bg-emerald-600 text-white'
                    : isDark 
                    ? 'bg-white text-black hover:bg-slate-100 shadow-md font-bold' 
                    : 'bg-slate-900 text-white hover:bg-black'
                }`} 
                type="submit"
                aria-label="Subscribe"
              >
                {submittingNewsletter ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : newsletterSuccess ? (
                  <Check size={16} />
                ) : (
                  <ArrowRight size={16} />
                )}
              </button>
            </form>
            {newsletterSuccess ? (
              <p className="text-[11px] font-semibold text-emerald-600 mb-6">
                Thank you for subscribing to our newsletter!
              </p>
            ) : newsletterError ? (
              <p className="text-[11px] font-semibold text-rose-500 mb-6">
                {newsletterError}
              </p>
            ) : (
              <div className="mb-5" />
            )}

            {/* Social Icons */}
            <div className="flex items-center gap-3">
              {config.socialLinks?.facebook && (
                <a 
                  href={config.socialLinks.facebook} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  aria-label="Facebook"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group border ${
                    isDark 
                      ? 'bg-white/10 border-white/20 text-white hover:text-[#1877F2] hover:bg-white/20 hover:border-[#1877F2]' 
                      : 'bg-white border-slate-200 text-slate-600 hover:text-[#1877F2] hover:border-[#1877F2]'
                  }`}
                >
                  <Facebook size={18} />
                </a>
              )}

              {config.socialLinks?.instagram && (
                <a 
                  href={config.socialLinks.instagram} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  aria-label="Instagram"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group border ${
                    isDark 
                      ? 'bg-white/10 border-white/20 text-white hover:text-[#E4405F] hover:bg-white/20 hover:border-[#E4405F]' 
                      : 'bg-white border-slate-200 text-slate-600 hover:text-[#E4405F] hover:border-[#E4405F]'
                  }`}
                >
                  <Instagram size={18} />
                </a>
              )}

              {config.socialLinks?.tiktok && (
                <a 
                  href={config.socialLinks.tiktok} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  aria-label="TikTok"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group border ${
                    isDark 
                      ? 'bg-white/10 border-white/20 text-white hover:text-white hover:bg-white/20 hover:border-white/50' 
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-900'
                  }`}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.04-.1z" />
                  </svg>
                </a>
              )}

              {config.socialLinks?.whatsapp && (
                <a 
                  href={config.socialLinks.whatsapp} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  aria-label="WhatsApp"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group border ${
                    isDark 
                      ? 'bg-white/10 border-white/20 text-white hover:text-[#25D366] hover:bg-white/20 hover:border-[#25D366]' 
                      : 'bg-white border-slate-200 text-slate-600 hover:text-[#25D366] hover:border-[#25D366]'
                  }`}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
                  </svg>
                </a>
              )}

              {config.socialLinks?.xiaohongshu && (
                <a 
                  href={config.socialLinks.xiaohongshu} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  aria-label="Xiaohongshu"
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-sm group border ${
                    isDark 
                      ? 'bg-white/10 border-white/20 text-white hover:text-[#FE2C55] hover:bg-white/20 hover:border-[#FE2C55]' 
                      : 'bg-white border-slate-200 text-slate-600 hover:text-[#FE2C55] hover:border-[#FE2C55]'
                  }`}
                >
                  <img 
                    src="/assets/aistudio/xhs_logo_69875a2e.png" 
                    className={`w-5 h-5 object-contain rounded-[4px] transition-opacity ${
                      isDark 
                        ? 'opacity-90 group-hover:opacity-100' 
                        : 'opacity-85 group-hover:opacity-100'
                    }`} 
                    referrerPolicy="no-referrer" 
                    alt="Xiaohongshu" 
                  />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className={`flex flex-col items-center justify-center pt-5 border-t ${
          isDark ? 'border-white/15' : 'border-slate-200'
        }`}>
           <p className={`text-[11px] font-bold uppercase tracking-[0.25em] text-center ${
             isDark ? 'text-white/70' : 'text-slate-500'
           }`}>
             {formattedCopyright}
           </p>
           {config.ssmNumber && (
             <p className={`text-[10px] font-semibold tracking-[0.18em] uppercase mt-1 text-center ${
               isDark ? 'text-white/50' : 'text-slate-400'
             }`}>
               {config.ssmNumber}
             </p>
           )}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
