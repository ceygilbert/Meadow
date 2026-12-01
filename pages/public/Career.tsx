import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  FileText,
  CheckCircle2,
  X,
  AlertCircle,
  Loader2,
  ExternalLink,
  ArrowRight
} from 'lucide-react';
import PublicNavbar from '../../components/PublicNavbar';
import Footer from '../../components/Footer';
import FloatingWhatsApp from '../../components/FloatingWhatsApp';
import SidebarCart from '../../components/SidebarCart';
import { useAuth } from '../../lib/AuthContext';
import { useCart } from '../../lib/CartContext';
import { submitCareerApplication } from '../../services/inboxService';
import careerWorkspaceImg from '../../src/assets/images/meadow_career_workspace_1796165213809.jpg';

const BRANCH_OPTIONS = [
  'Any Johor Branch',
  'Johor Jaya HQ (Jalan Ros Merah)',
  'Meadow Computer Plaza Pelangi',
  'ASUS Concept Store (Plaza Pelangi)',
  'HP World Meadow Computer (Toppen)',
  'Meadow Computer Taman Universiti (Skudai)',
  'Huawei Authorized Experience Store (Plaza Pelangi)'
];

const DEPARTMENT_OPTIONS = [
  'Retail Sales & Customer Advisory',
  'Technical Workshop & PC Assembly',
  'Customer Service & Warranty Support',
  'Operations, Inventory & Logistics',
  'E-Commerce & Marketing',
  'Internship / Industrial Training',
  'General Application'
];

const BENEFITS = [
  {
    number: '1',
    title: 'Training & Growth',
    description:
      'Meadow Computer provides structured on-the-job product and technical training guided by experienced retail specialists and workshop technicians across our Meadow Computer, ASUS, and HP concept stores, with clear pathways for career progression.',
    offsetClass: 'md:ml-[4%] lg:ml-[6%]'
  },
  {
    number: '2',
    title: 'EPF, SOCSO & Rewards',
    description:
      'Full-time team members receive competitive monthly remuneration paired with sales commissions, team performance incentives, and full statutory EPF, SOCSO, and EIS contributions across all Johor retail outlets and our Johor Jaya headquarters.',
    offsetClass: 'md:ml-[24%] lg:ml-[28%]'
  },
  {
    number: '3',
    title: 'Paid Leave & Welfare',
    description:
      'We provide paid annual leave, medical and sick leave coverage, public holidays, and staff purchase privileges on laptops, components, and everyday IT products so every team member is well supported.',
    offsetClass: 'md:ml-[46%] lg:ml-[54%]'
  }
];

interface UploadedResume {
  file: File;
  filename: string;
  size: number;
  mimetype: string;
  publicUrl: string;
  uploadedAt: string;
}

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
};

const Career: React.FC = () => {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { cartCount, setIsCartOpen } = useCart();
  const [scrolled, setScrolled] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close modal on Escape and lock body scroll when modal is open
  useEffect(() => {
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isModalOpen]);

  const [formData, setFormData] = useState({
    fullName: profile?.full_name || '',
    email: user?.email || '',
    phone: profile?.phone || '',
    position: DEPARTMENT_OPTIONS[0],
    employmentType: 'Full-Time',
    preferredBranch: BRANCH_OPTIONS[0],
    earliestStartDate: '',
    coverLetter: ''
  });

  // Resume attachment states
  const [resumeAttachment, setResumeAttachment] = useState<UploadedResume | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Submission states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedApplication, setSubmittedApplication] = useState<any | null>(null);

  const openApplicationModal = () => {
    setSubmitError(null);
    setUploadError(null);
    setIsModalOpen(true);
  };

  const closeApplicationModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
  };

  const processResumeFile = async (file: File) => {
    setUploadError(null);

    const maxSize = 15 * 1024 * 1024;
    if (file.size > maxSize) {
      setUploadError('File size exceeds 15MB. Please select a smaller file.');
      return;
    }

    const allowedExtensions = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp', '.rtf', '.txt'];
    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');
    if (!allowedExtensions.includes(ext)) {
      setUploadError('Unsupported file format. Please upload PDF, DOC, DOCX, JPG, or PNG.');
      return;
    }

    setIsUploadingFile(true);
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('bucket', 'resumes');

      const response = await fetch('/api/upload?bucket=resumes', {
        method: 'POST',
        body
      });

      const contentType = response.headers.get('content-type') || '';
      const result = contentType.includes('application/json')
        ? await response.json().catch(() => ({}))
        : {};

      if (!response.ok || !result.publicUrl) {
        setResumeAttachment(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setUploadError(result.error || `Failed to upload resume (HTTP ${response.status}). Please try again.`);
        return;
      }

      setResumeAttachment({
        file,
        filename: result.originalName || file.name,
        size: file.size,
        mimetype: result.mimetype || file.type || 'application/octet-stream',
        publicUrl: result.publicUrl,
        uploadedAt: new Date().toISOString()
      });
    } catch (err: any) {
      setResumeAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadError(err?.message || 'Network error uploading resume. Please try again.');
    } finally {
      setIsUploadingFile(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      processResumeFile(selectedFile);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      processResumeFile(droppedFile);
    }
  };

  const handleRemoveResume = () => {
    setResumeAttachment(null);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!formData.fullName.trim() || !formData.email.trim()) {
      setSubmitError('Please fill in your full name and email address.');
      return;
    }

    if (!resumeAttachment || !resumeAttachment.publicUrl || resumeAttachment.publicUrl.startsWith('blob:')) {
      setUploadError('Please upload your resume attachment before submitting.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        position: formData.position,
        employmentType: formData.employmentType,
        preferredBranch: formData.preferredBranch,
        earliestStartDate: formData.earliestStartDate,
        coverLetter: formData.coverLetter.trim(),
        resume: {
          filename: resumeAttachment.filename,
          size: resumeAttachment.size,
          formattedSize: formatFileSize(resumeAttachment.size),
          mimetype: resumeAttachment.mimetype,
          url: resumeAttachment.publicUrl,
          uploadedAt: resumeAttachment.uploadedAt
        }
      };

      const result = await submitCareerApplication(payload);
      if (result.success && result.data) {
        setSubmittedApplication(result.data);
      } else {
        setSubmitError(result.error || 'Unable to save your application right now. Please try again.');
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'Network error while submitting application. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetApplicationForm = () => {
    setSubmittedApplication(null);
    setResumeAttachment(null);
    setUploadError(null);
    setSubmitError(null);
    setFormData({
      fullName: profile?.full_name || '',
      email: user?.email || '',
      phone: profile?.phone || '',
      position: DEPARTMENT_OPTIONS[0],
      employmentType: 'Full-Time',
      preferredBranch: BRANCH_OPTIONS[0],
      earliestStartDate: '',
      coverLetter: ''
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#1E2D2F] font-sans selection:bg-[#1E2D2F] selection:text-white overflow-x-hidden">
      <PublicNavbar
        user={user}
        profile={profile}
        cartCount={cartCount}
        onOpenAuth={() => navigate('/customer/login')}
        onOpenCart={() => setIsCartOpen(true)}
        scrolled={scrolled}
      />
      <SidebarCart />

      {/* Section 1: Editorial Split Hero */}
      <section className="pt-36 sm:pt-44 md:pt-52 pb-16 md:pb-24 px-6 sm:px-10 md:px-14 max-w-[1360px] mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column: Clean Display Title */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-5"
          >
            <h1 className="text-[2.5rem] sm:text-[3.25rem] md:text-[3.75rem] font-normal text-[#1E2D2F] tracking-[-0.025em] leading-[1.12] text-balance">
              Careers with
              <br />
              Meadow
            </h1>
          </motion.div>

          {/* Right Column: Mission Copy & Outlined CTA Button */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="lg:col-span-6 lg:col-start-7 space-y-6 max-w-[520px]"
          >
            <p className="text-[15px] sm:text-base md:text-[17px] leading-[1.68] text-[#1E2D2F] font-normal">
              Since 1995, Meadow Computer has grown from a local IT distributor into a trusted retail name across Johor, operating Meadow Computer outlets alongside official ASUS and HP concept stores with a dedicated team built on honest advice and dependable technical support.
            </p>
            <p className="text-[15px] sm:text-base md:text-[17px] leading-[1.68] text-[#1E2D2F] font-normal">
              Whether you are experienced in IT retail, PC assembly, warranty support, and operations, or a fresh graduate eager to learn in a hands-on environment, all qualified applicants will receive fair consideration for employment without regard to race, religion, gender, age, national origin, marital status, or personal background across all our Johor branches.
            </p>

            <div className="pt-2">
              <button
                type="button"
                onClick={openApplicationModal}
                className="px-7 py-2.5 rounded-full border-[1.5px] border-[#1E2D2F] text-[#1E2D2F] text-sm font-medium hover:bg-[#1E2D2F] hover:text-white transition-colors duration-200 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E2D2F] focus-visible:ring-offset-2"
              >
                Send Your Application
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Section 2: Centered Wide Editorial Workspace Photo */}
      <section className="px-6 sm:px-10 md:px-14 pb-20 md:pb-28 max-w-[1120px] mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.14 }}
          className="w-full aspect-[16/10] sm:aspect-[16/9] bg-slate-100 overflow-hidden"
        >
          {!heroImgFailed ? (
            <img
              src={careerWorkspaceImg}
              alt="Meadow Computer headquarters and retail showroom atrium"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-[#1E2D2F]/60 px-6 text-center">
              <p className="text-lg font-medium">Meadow Computer · Johor Jaya HQ & Retail Stores</p>
              <p className="text-sm mt-1">Serving Johor with IT Retail, Custom PCs & Technical Support Since 1995</p>
            </div>
          )}
        </motion.div>
      </section>

      {/* Section 3: Sunlit Yellow Staggered Benefits Showcase */}
      <section className="px-3 sm:px-5 md:px-6 pb-4 md:pb-5">
        <div className="bg-[#FCE848] text-[#1E2D2F] px-6 sm:px-10 md:px-14 pt-5 sm:pt-6 pb-20 sm:pb-24 md:pb-32">
          {/* Top 3-column repeated label bar */}
          <div className="max-w-[1360px] mx-auto grid grid-cols-3 items-center text-xs font-semibold text-[#1E2D2F] pb-12 sm:pb-16 md:pb-20">
            <span className="text-left">Benefits</span>
            <span className="text-center">Benefits</span>
            <span className="text-right">Benefits</span>
          </div>

          {/* Staggered diagonal numbered benefits */}
          <div className="max-w-[1280px] mx-auto space-y-14 sm:space-y-18 md:space-y-24">
            {BENEFITS.map((benefit) => (
              <div
                key={benefit.number}
                className={`max-w-[460px] ${benefit.offsetClass}`}
              >
                <div className="flex items-center gap-4">
                  <span className="w-9 h-9 rounded-full border border-[#1E2D2F]/60 flex items-center justify-center text-sm font-normal tabular-nums shrink-0">
                    {benefit.number}
                  </span>
                  <h2 className="text-3xl sm:text-4xl md:text-[2.75rem] font-normal tracking-[-0.02em] leading-[1.15] text-[#1E2D2F]">
                    {benefit.title}
                  </h2>
                </div>
                <p className="sm:pl-[52px] mt-4 text-sm sm:text-[15px] leading-[1.68] text-[#1E2D2F]/90 font-normal">
                  {benefit.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Dark Slate-Teal Application Popup Trigger Section */}
      <section className="bg-[#243436] text-white px-6 sm:px-10 md:px-14 pt-6 pb-24 sm:pb-28 md:pb-32">
        {/* Top 3-column repeated label bar */}
        <div className="max-w-[1360px] mx-auto grid grid-cols-3 items-center text-xs font-semibold text-white/95">
          <span className="text-left">Join Our Team</span>
          <span className="text-center">Join Our Team</span>
          <span className="text-right">Join Our Team</span>
        </div>

        {/* Centered Invitation Copy + Giant Outlined Pill CTA Button */}
        <div className="max-w-[960px] mx-auto mt-14 sm:mt-18 md:mt-24 text-center">
          <p className="max-w-md mx-auto text-sm sm:text-[15px] leading-[1.7] text-white/85 font-normal">
            Ready to build your career with Meadow Computer across Johor Jaya HQ, Plaza Pelangi, Toppen, or Taman Universiti? Send us your application and resume directly.
          </p>

          <div className="mt-10 sm:mt-14">
            <button
              type="button"
              onClick={openApplicationModal}
              className="w-full h-20 sm:h-24 md:h-28 px-8 sm:px-12 rounded-full border-[2px] border-white/90 text-white/90 hover:bg-white hover:text-[#243436] transition-colors duration-200 flex items-center justify-between gap-4 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-[#243436]"
            >
              <span className="text-base sm:text-lg md:text-xl font-normal tracking-wide text-left">
                Send Us Your Application
              </span>
              <ArrowRight
                className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 transition-transform duration-200 group-hover:translate-x-1.5"
                strokeWidth={1.75}
              />
            </button>
          </div>

          <p className="mt-7 text-xs text-white/55 tracking-wide">
            Retail Sales · Technical Workshop · Customer Support · Operations &amp; Logistics · Internship
          </p>
        </div>
      </section>

      {/* Application Form Popup Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeApplicationModal}
            className="fixed inset-0 z-[300] bg-[#142022]/70 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="career-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-6 sm:px-8 py-5 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
                <div>
                  <h2
                    id="career-modal-title"
                    className="text-xl sm:text-2xl font-semibold text-[#1E2D2F] tracking-tight"
                  >
                    Send Us Your Application
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    Fill in your particulars and attach your latest resume. Applications are sent directly to our hiring inbox.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeApplicationModal}
                  disabled={isSubmitting}
                  aria-label="Close application form"
                  className="w-10 h-10 rounded-full border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="px-6 sm:px-8 py-6 overflow-y-auto flex-1">
                <AnimatePresence mode="wait">
                  {submittedApplication ? (
                    <motion.div
                      key="submitted"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="py-10 px-4 text-center space-y-6"
                    >
                      <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                        <CheckCircle2 size={32} />
                      </div>

                      <div className="space-y-2 max-w-md mx-auto">
                        <h3 className="text-xl font-semibold text-[#1E2D2F]">
                          Thank You for Applying
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          We have received your application and resume attachment (
                          <span className="font-semibold text-slate-900">
                            {submittedApplication.resume?.filename}
                          </span>
                          ). Our hiring team will contact you if your profile matches our current requirements.
                        </p>
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={resetApplicationForm}
                          className="px-6 py-2.5 rounded-full border border-[#1E2D2F] text-[#1E2D2F] hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Submit Another Application
                        </button>
                        <button
                          type="button"
                          onClick={closeApplicationModal}
                          className="px-6 py-2.5 rounded-full bg-[#243436] hover:bg-[#192527] text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.form
                      key="form"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onSubmit={handleSubmit}
                      className="space-y-5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Full Name <span className="text-rose-600">*</span>
                          </label>
                          <input
                            required
                            type="text"
                            placeholder="Your full name"
                            value={formData.fullName}
                            onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Phone Number <span className="text-rose-600">*</span>
                          </label>
                          <input
                            required
                            type="tel"
                            placeholder="e.g. 012-345 6789"
                            value={formData.phone}
                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Email Address <span className="text-rose-600">*</span>
                          </label>
                          <input
                            required
                            type="email"
                            placeholder="name@example.com"
                            value={formData.email}
                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Preferred Store Location
                          </label>
                          <select
                            value={formData.preferredBranch}
                            onChange={(e) => setFormData({ ...formData, preferredBranch: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          >
                            {BRANCH_OPTIONS.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Department / Role
                          </label>
                          <select
                            value={formData.position}
                            onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          >
                            {DEPARTMENT_OPTIONS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Employment Type
                          </label>
                          <select
                            value={formData.employmentType}
                            onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          >
                            <option value="Full-Time">Full-Time</option>
                            <option value="Part-Time">Part-Time</option>
                            <option value="Internship">Internship</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Available Start Date
                          </label>
                          <input
                            type="date"
                            value={formData.earliestStartDate}
                            onChange={(e) => setFormData({ ...formData, earliestStartDate: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors"
                          />
                        </div>
                      </div>

                      {/* Resume / Attachment Upload Section */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Resume / CV Attachment <span className="text-rose-600">*</span>
                          </label>
                          <span className="text-[11px] text-slate-400">
                            PDF, DOC, DOCX, JPG, PNG (Max 15MB)
                          </span>
                        </div>

                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.rtf,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
                          onChange={handleFileChange}
                          className="hidden"
                        />

                        {!resumeAttachment ? (
                          <div
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                            className={`rounded-2xl border border-dashed p-6 text-center transition-colors cursor-pointer ${
                              isDragging
                                ? 'border-[#243436] bg-slate-50'
                                : uploadError
                                ? 'border-rose-300 bg-rose-50/30'
                                : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-400'
                            }`}
                          >
                            {isUploadingFile ? (
                              <div className="py-2 flex flex-col items-center justify-center gap-2">
                                <Loader2 size={22} className="text-[#243436] animate-spin" />
                                <p className="text-xs font-semibold text-slate-600">
                                  Uploading resume...
                                </p>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-700">
                                  <Upload size={17} />
                                </div>
                                <div>
                                  <p className="text-xs sm:text-sm font-semibold text-slate-800">
                                    Click to attach your resume{' '}
                                    <span className="font-normal text-slate-500">or drag and drop here</span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    PDF, Word (.doc, .docx), or Image
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-[#243436] text-white flex items-center justify-center shrink-0">
                                <FileText size={16} />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                  {resumeAttachment.filename}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {formatFileSize(resumeAttachment.size)} · Attached
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {resumeAttachment.publicUrl && (
                                <a
                                  href={resumeAttachment.publicUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1"
                                >
                                  <ExternalLink size={12} /> View
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                              >
                                Change
                              </button>
                              <button
                                type="button"
                                onClick={handleRemoveResume}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
                                title="Remove file"
                              >
                                <X size={15} />
                              </button>
                            </div>
                          </div>
                        )}

                        {uploadError && (
                          <div className="mt-2 flex items-center gap-2 text-xs font-medium text-rose-600">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{uploadError}</span>
                          </div>
                        )}
                      </div>

                      {/* Additional Message */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Additional Message <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <textarea
                          rows={3}
                          placeholder="Tell us briefly about yourself or your past work experience..."
                          value={formData.coverLetter}
                          onChange={(e) => setFormData({ ...formData, coverLetter: e.target.value })}
                          className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm text-slate-900 outline-none focus:bg-white focus:border-[#243436] transition-colors resize-y"
                        />
                      </div>

                      {submitError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs font-medium text-rose-700">
                          <AlertCircle size={15} className="shrink-0" />
                          <span>{submitError}</span>
                        </div>
                      )}

                      <div className="pt-2 flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={closeApplicationModal}
                          disabled={isSubmitting}
                          className="px-5 py-2.5 rounded-full border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting || isUploadingFile}
                          className="px-7 py-2.5 bg-[#243436] hover:bg-[#192527] text-white rounded-full font-semibold text-xs tracking-wide transition-colors disabled:opacity-50 disabled:cursor-wait inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {isSubmitting ? (
                            <>
                              <Loader2 size={14} className="animate-spin" />
                              Submitting...
                            </>
                          ) : (
                            'Submit Application'
                          )}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Footer />
      <FloatingWhatsApp />
    </div>
  );
};

export default Career;
