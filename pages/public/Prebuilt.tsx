import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { 
  Cpu, 
  Microchip, 
  MemoryStick, 
  HardDrive, 
  CircuitBoard, 
  Fan, 
  Power,
  ChevronRight,
  Wifi,
  PackageCheck,
  ShieldCheck,
  Grid,
  Zap
} from 'lucide-react';
import StudioNavbar from '../../components/StudioNavbar';
import Breadcrumbs from '../../components/Breadcrumbs';
import WaveGradient from '../../components/WaveGradient';
import { supabase } from '../../lib/supabase';
import { isProductPublished } from '../../types';

interface PrebuiltDisplayPackage {
  id: string;
  link: string;
  title: string;
  type: string;
  cpuModel: string;
  gpuModel: string;
  image: string;
  badge: string;
  price: string;
  specs: Array<{ icon: React.ReactNode; text: string }>;
}

const Prebuilt: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeType = searchParams.get('type') || 'all';
  const [packages, setPackages] = useState<PrebuiltDisplayPackage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDbPrebuilts = async () => {
      try {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .eq('is_prebuilt', true)
          .order('price', { ascending: true });

        if (!error && data) {
          const publishedData = data.filter(isProductPublished);
          const mapped: PrebuiltDisplayPackage[] = publishedData.map((prod) => {
            const s = (typeof prod.specs === 'object' && prod.specs !== null ? prod.specs : {}) as Record<string, any>;
            const specsList: Array<{ icon: React.ReactNode; text: string }> = [];

            const gpu = String(s.Graphics || s.graphics || s.gpu || s.GPU || '').trim();
            const cpu = String(s.Processor || s.processor || s.cpu || s.CPU || '').trim();
            const ram = String(s.Memory || s.memory || s.ram || s.RAM || '').trim();
            const ssd = String(s.Storage || s.storage || s.ssd || s.SSD || '').trim();

            if (Array.isArray(s.specs_list) && s.specs_list.length > 0) {
              const icons = [
                <Cpu size={18} key={1} />,
                <Microchip size={18} key={2} />,
                <MemoryStick size={18} key={3} />,
                <HardDrive size={18} key={4} />,
                <CircuitBoard size={18} key={5} />,
                <Fan size={18} key={6} />,
                <Power size={18} key={7} />
              ];
              s.specs_list.forEach((txt: string, idx: number) => {
                specsList.push({ icon: icons[idx % icons.length], text: txt });
              });
            } else {
              if (gpu) specsList.push({ icon: <Cpu size={18} />, text: gpu });
              if (cpu) specsList.push({ icon: <Microchip size={18} />, text: cpu });
              if (ram) specsList.push({ icon: <MemoryStick size={18} />, text: ram });
              if (ssd) specsList.push({ icon: <HardDrive size={18} />, text: ssd });
            }

            return {
              id: prod.slug || prod.id,
              link: `/product/${prod.slug || prod.id}`,
              title: prod.name,
              type: s.build_type || 'ready-to-ship',
              cpuModel: String(s.cpu_model || cpu || '').trim(),
              gpuModel: String(s.gpu_model || gpu || '').trim(),
              image: prod.image_url || '/assets/builds/unbeatable-rtx-combo.png',
              badge: s.badge || (s.build_type === 'powered-by-brand' ? 'POWERED BY BRAND' : 'READY TO SHIP'),
              price: Number(prod.price).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
              specs: specsList
            };
          });

          setPackages(mapped);
        }
      } catch (err) {
        console.warn('Failed to load prebuilts from database:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchDbPrebuilts();
  }, []);

  const filteredPackages = packages.filter(pkg => {
    if (activeType === 'ready-to-ship') return pkg.type === 'ready-to-ship';
    if (activeType === 'powered-by-brand') return pkg.type === 'powered-by-brand';
    return true;
  });

  return (
    <div className="min-h-screen bg-[#050607] text-slate-100 selection:bg-red-600 selection:text-white overflow-x-hidden">
      
      {/* Header */}
      <StudioNavbar />

      <div className="max-w-[1600px] mx-auto px-8 md:px-16 pt-36 md:pt-44">
        {/* Build PC Hero Banner */}
        <div className="relative mb-12 rounded-2xl overflow-hidden border border-white/10 bg-gradient-to-r from-[#0d0e11] via-[#121418] to-[#1a0a0f] p-8 md:p-12 shadow-2xl">
          {/* Ambient Glows */}
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-rose-600/15 rounded-full blur-[100px] pointer-events-none"></div>
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-purple-600/10 rounded-full blur-[100px] pointer-events-none"></div>

          <div className="grid lg:grid-cols-12 gap-8 items-center relative z-10">
            {/* Text Content */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-rose-600/10 border border-rose-500/20 text-rose-400 text-xs font-black uppercase tracking-[0.25em]">
                <Cpu size={14} className="text-rose-500 animate-pulse" />
                <span>Next-Gen System Configurator</span>
              </div>

              <h1 className="text-4xl md:text-6xl xl:text-7xl font-black uppercase tracking-tight text-white leading-none">
                BUILD YOUR <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-500 via-rose-400 to-amber-400">DREAM PC</span>
              </h1>

              <p className="text-slate-300 text-base md:text-lg font-medium max-w-2xl leading-relaxed">
                Engineer your ultimate workstation or gaming rig with complete freedom. Select premium flagship processors, graphics cards, liquid cooling, and custom chassis with real-time hardware compatibility validation.
              </p>

              <div className="flex flex-wrap items-center gap-6 pt-2">
                <div className="flex items-center gap-3 bg-white/5 border border-white/10 px-4 py-2.5 rounded-2xl">
                  <div className="w-8 h-8 rounded-xl bg-rose-600/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                    <Zap size={16} />
                  </div>
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-white">Live Wattage</div>
                    <div className="text-[10px] text-slate-400 font-medium">Auto PSU Estimator</div>
                  </div>
                </div>

                <div className="flex items-center gap-3 bg-white/5 border border-white/10 px-4 py-2.5 rounded-2xl">
                  <div className="w-8 h-8 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-400">
                    <Microchip size={16} />
                  </div>
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-white">100% Compatible</div>
                    <div className="text-[10px] text-slate-400 font-medium">Smart Socket Check</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Banner Image */}
            <div className="lg:col-span-5 relative">
              <div className="relative rounded-xl overflow-hidden border border-white/15 shadow-2xl group">
                <img
                  src="https://images.unsplash.com/photo-1587202372775-e229f172b9d7?q=80&w=1200&auto=format&fit=crop"
                  alt="Build PC Custom Rig Banner"
                  className="w-full h-[260px] md:h-[320px] object-cover object-center group-hover:scale-105 transition-transform duration-700"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d0e11] via-transparent to-transparent opacity-80"></div>
                <div className="absolute bottom-4 left-4 right-4 p-4 rounded-2xl bg-black/60 backdrop-blur-md border border-white/10 flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-widest text-white">Meadow Custom Showcase</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 bg-rose-600/20 border border-rose-500/30 px-3 py-1 rounded-full">Pro Assembly</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <Breadcrumbs items={[{ label: 'PRE-BUILT SYSTEMS' }]} />
      </div>

      {/* Hero Section */}
      <section className="pt-40 pb-16 px-8 md:px-16">
        <div className="max-w-[1600px] mx-auto">
          <h1 className="text-6xl md:text-9xl font-black uppercase tracking-tighter text-white mb-6">Pre-Built PC</h1>
          <p className="text-xl text-slate-400 max-w-2xl">High-performance systems, expertly assembled and ready for deployment.</p>
        </div>
      </section>

      {/* PC Packages */}
      <section className="py-16 px-4 md:px-8 lg:px-16 bg-[#0a0b0c]">
        <div className="max-w-[1600px] mx-auto">
          
          {/* Sub Items Filter Tabs */}
          <div className="flex flex-wrap items-center justify-center gap-3 mb-16 border-b border-white/5 pb-8">
            <button
              onClick={() => setSearchParams({})}
              className={`px-8 py-3.5 rounded-full text-xs font-black uppercase tracking-[0.2em] transition-all flex items-center gap-2.5 ${
                activeType === 'all'
                  ? 'bg-white text-slate-900 shadow-lg shadow-white/10'
                  : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border border-white/10'
              }`}
            >
              <Grid size={16} />
              <span>All Pre-Builts</span>
            </button>

            <button
              onClick={() => setSearchParams({ type: 'ready-to-ship' })}
              className={`px-8 py-3.5 rounded-full text-xs font-black uppercase tracking-[0.2em] transition-all flex items-center gap-2.5 ${
                activeType === 'ready-to-ship'
                  ? 'bg-red-600 text-white shadow-lg shadow-red-600/30'
                  : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border border-white/10'
              }`}
            >
              <PackageCheck size={16} />
              <span>Ready-to-Ship PCs</span>
            </button>

            <button
              onClick={() => setSearchParams({ type: 'powered-by-brand' })}
              className={`px-8 py-3.5 rounded-full text-xs font-black uppercase tracking-[0.2em] transition-all flex items-center gap-2.5 ${
                activeType === 'powered-by-brand'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
                  : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border border-white/10'
              }`}
            >
              <ShieldCheck size={16} />
              <span>Powered by Brand</span>
            </button>
          </div>
          
          {loading ? (
            <div className="py-20 text-center text-slate-400 text-sm font-medium">
              Loading pre-built PC packages...
            </div>
          ) : filteredPackages.length === 0 ? (
            <div className="py-20 text-center text-slate-400 text-sm font-medium">
              No pre-built PC packages are currently available in this category.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredPackages.map((pkg) => (
                <div key={pkg.id} className="flex flex-col bg-[#0d0e0f] border border-white/5 rounded-2xl overflow-hidden group hover:border-red-600/30 transition-all duration-500 shadow-2xl">
                  {/* Card Header */}
                  <div className="p-6 text-center bg-gradient-to-b from-white/[0.03] to-transparent border-b border-white/5">
                    <h3 className="text-xl font-bold text-white tracking-tight mb-2">{pkg.title}</h3>
                    {(pkg.cpuModel || pkg.gpuModel) && (
                      <div className="flex items-center justify-center flex-wrap gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                        {pkg.cpuModel && <span className="text-red-400 line-clamp-1">{pkg.cpuModel}</span>}
                        {pkg.cpuModel && pkg.gpuModel && <span className="text-white/20">•</span>}
                        {pkg.gpuModel && <span className="text-emerald-400 line-clamp-1">{pkg.gpuModel}</span>}
                      </div>
                    )}
                  </div>

                  {/* Image Section */}
                  <div className="relative aspect-[4/3] overflow-hidden bg-white/[0.03]">
                    <img 
                      src={pkg.image} 
                      alt={pkg.title}
                      className="w-full h-full object-contain p-4 transition-transform duration-700 group-hover:scale-105"
                      referrerPolicy="no-referrer"
                    />
                    {/* Badge */}
                    <div className="absolute top-4 right-4 z-10">
                      <div className={`backdrop-blur-md px-3 py-1.5 rounded-lg border flex items-center gap-2 shadow-xl ${
                        pkg.type === 'powered-by-brand' 
                          ? 'bg-blue-600/90 border-blue-400/30 text-white' 
                          : 'bg-red-600/90 border-red-400/30 text-white'
                      }`}>
                        <Wifi size={14} className="text-white" />
                        <span className="text-[9px] font-bold uppercase tracking-widest leading-none">{pkg.badge}</span>
                      </div>
                    </div>
                  </div>

                  {/* Specs List */}
                  <div className="p-6 space-y-3.5 flex-grow">
                    {pkg.specs.map((spec, i) => (
                      <div key={i} className="flex items-start gap-3.5 group/spec">
                        <div className="mt-0.5 text-white/40 group-hover/spec:text-red-500 transition-colors shrink-0">
                          {spec.icon}
                        </div>
                        <p className="text-xs text-slate-300 font-medium leading-relaxed">
                          {spec.text}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Footer / Price */}
                  <div className="p-6 mt-auto border-t border-white/5 bg-white/[0.02]">
                    <div className="flex items-center justify-between mb-6">
                      <div className="space-y-1">
                        <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Starting from</p>
                        <p className="text-3xl font-bold text-white tracking-tight">RM{pkg.price}</p>
                      </div>
                      <Link 
                        to={pkg.link}
                        className="w-12 h-12 rounded-full bg-red-600 flex items-center justify-center text-white hover:bg-red-700 transition-all shadow-lg group/btn"
                      >
                        <ChevronRight size={24} className="group-hover/btn:translate-x-0.5 transition-transform" />
                      </Link>
                    </div>
                    <Link 
                      to={pkg.link}
                      className="block w-full py-4 bg-white/5 border border-white/10 text-white text-xs font-bold uppercase tracking-[0.2em] rounded-xl hover:bg-red-600 hover:border-red-600 transition-all text-center"
                    >
                      View Build
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      <WaveGradient />
    </div>
  );
};

export default Prebuilt;
