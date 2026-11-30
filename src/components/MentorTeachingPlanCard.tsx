import React, { useState, useEffect } from 'react';
import {
  Check,
  XCircle,
  IndianRupee,
  Gift,
  CalendarClock,
  BookOpen,
} from 'lucide-react';
import {
  MentorshipRequest,
  MentorTeachingPreference,
  TeachingMode,
  FeeBillingUnit,
  TeachingPlanProposalInput,
  FREE_DEMO_COUNT_OPTIONS,
  validateTeachingPlanInput,
} from '../utils/mentorHubLogic';

interface MentorTeachingPlanCardProps {
  request: MentorshipRequest;
  mentorDefaultPreference?: MentorTeachingPreference;
  onAcceptWithPlan: (input: TeachingPlanProposalInput) => void;
  onDecline: () => void;
}

export const MentorTeachingPlanCard: React.FC<MentorTeachingPlanCardProps> = ({
  request,
  mentorDefaultPreference,
  onAcceptWithPlan,
  onDecline,
}) => {
  const initialMode: TeachingMode =
    mentorDefaultPreference === 'paid_with_demos' ? 'paid' : 'free';

  const [mode, setMode] = useState<TeachingMode>(initialMode);
  const [subjectCovered, setSubjectCovered] = useState<string>(
    request.requestedSubject || request.courseCategory || ''
  );
  const [feeInput, setFeeInput] = useState<string>('499');
  const [feeUnit, setFeeUnit] = useState<FeeBillingUnit>('session');
  const [freeDemoClasses, setFreeDemoClasses] = useState<number>(2);
  const [firstDemoSlot, setFirstDemoSlot] = useState<string>('');
  const [welcomeNote, setWelcomeNote] = useState<string>('');
  const [errors, setErrors] = useState<{
    subjectCovered?: string;
    feeInr?: string;
    freeDemoClasses?: string;
  }>({});

  // Sync defaults cleanly when switching between incoming student requests
  useEffect(() => {
    setMode(mentorDefaultPreference === 'paid_with_demos' ? 'paid' : 'free');
    setSubjectCovered(request.requestedSubject || request.courseCategory || '');
    setFeeInput('499');
    setFeeUnit('session');
    setFreeDemoClasses(2);
    setFirstDemoSlot('');
    setWelcomeNote('');
    setErrors({});
  }, [request.id, request.requestedSubject, request.courseCategory, mentorDefaultPreference]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedFee = mode === 'paid' ? Number(feeInput) : undefined;
    const payload: TeachingPlanProposalInput = {
      mode,
      subjectCovered: subjectCovered.trim() || request.requestedSubject || request.courseCategory,
      feeInr: parsedFee,
      feeUnit: mode === 'paid' ? feeUnit : undefined,
      freeDemoClasses: mode === 'paid' ? freeDemoClasses : 0,
      firstDemoSlot: firstDemoSlot.trim() || undefined,
      welcomeNote: welcomeNote.trim() || undefined,
    };

    const validation = validateTeachingPlanInput(payload);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    onAcceptWithPlan(payload);
  };

  const previewFeeNum = Number(feeInput);
  const previewSummary =
    mode === 'free'
      ? '100% Free Mentorship'
      : `Paid Mentorship · ₹${
          Number.isFinite(previewFeeNum) && previewFeeNum > 0
            ? Math.round(previewFeeNum).toLocaleString('en-IN')
            : '—'
        } / ${feeUnit} (${
          freeDemoClasses > 0
            ? `Includes ${freeDemoClasses} Free Demo ${
                freeDemoClasses === 1 ? 'Class' : 'Classes'
              }`
            : 'No Free Demo Classes'
        })`;

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="mentor-teaching-plan-form"
      noValidate
      className="border-b border-zinc-800 bg-zinc-900/65 p-5 space-y-4 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold text-amber-400">
            Configure Teaching Terms &amp; Respond
          </p>
          <h4 className="text-sm font-extrabold text-white">
            Set Mentorship Plan for {request.studentName}
          </h4>
          <p className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 text-zinc-200 font-semibold">
              <BookOpen className="w-3 h-3 text-amber-400" />
              <span>Subject: {request.requestedSubject || request.courseCategory}</span>
            </span>
            <span>·</span>
            <span>Course: {request.courseTitle}</span>
          </p>
        </div>
        <span className="text-[11px] font-mono text-zinc-400">
          Responding as {request.mentorName}
        </span>
      </div>

      {/* Free vs. Paid Mentorship Toggle */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-zinc-300">
          Teaching Mode
        </span>
        <div
          role="group"
          aria-label="Choose mentorship pricing mode"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          <button
            type="button"
            data-testid="teaching-mode-free"
            aria-pressed={mode === 'free'}
            onClick={() => {
              setMode('free');
              setErrors(prev => ({ ...prev, feeInr: undefined }));
            }}
            className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
              mode === 'free'
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Free Mentorship</span>
          </button>

          <button
            type="button"
            data-testid="teaching-mode-paid"
            aria-pressed={mode === 'paid'}
            onClick={() => setMode('paid')}
            className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
              mode === 'paid'
                ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-amber-500/50 hover:text-white'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Paid Mentorship</span>
          </button>
        </div>
      </div>

      {/* Paid Mentorship Fee + Free Demo Classes Controls */}
      {mode === 'paid' && (
        <div className="rounded-xl bg-zinc-950 border border-amber-500/35 p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="teaching-plan-fee-input"
                className="block text-[11px] font-semibold text-zinc-200"
              >
                Mentorship Fee (INR ₹)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-400 font-mono font-bold text-xs pointer-events-none">
                  ₹
                </span>
                <input
                  id="teaching-plan-fee-input"
                  data-testid="teaching-plan-fee-input"
                  type="number"
                  min={1}
                  step={1}
                  value={feeInput}
                  onChange={e => {
                    setFeeInput(e.target.value);
                    if (errors.feeInr) setErrors(prev => ({ ...prev, feeInr: undefined }));
                  }}
                  placeholder="499"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 pl-7 pr-3 py-2 text-xs font-mono tabular-nums text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
              {errors.feeInr && (
                <p className="text-[11px] text-rose-400">{errors.feeInr}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="teaching-plan-fee-unit"
                className="block text-[11px] font-semibold text-zinc-200"
              >
                Billing Cadence
              </label>
              <select
                id="teaching-plan-fee-unit"
                data-testid="teaching-plan-fee-unit"
                value={feeUnit}
                onChange={e => setFeeUnit(e.target.value as FeeBillingUnit)}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
              >
                <option value="session">Per Session (/ session)</option>
                <option value="month">Per Month (/ month)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-zinc-200">
                Free Demo Classes Before Paid Enrollment
              </span>
              <span className="text-[11px] font-mono tabular-nums text-amber-400">
                {freeDemoClasses === 0
                  ? '0 free demos'
                  : `${freeDemoClasses} free ${
                      freeDemoClasses === 1 ? 'demo class' : 'demo classes'
                    }`}
              </span>
            </div>
            <div
              role="group"
              aria-label="Select number of free demo classes"
              className="flex flex-wrap items-center gap-1.5"
            >
              {FREE_DEMO_COUNT_OPTIONS.map(count => {
                const isActive = freeDemoClasses === count;
                return (
                  <button
                    key={count}
                    type="button"
                    data-testid={`demo-count-${count}`}
                    aria-pressed={isActive}
                    onClick={() => setFreeDemoClasses(count)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500/60 hover:text-white'
                    }`}
                  >
                    {count === 0 ? '0 Demos' : `${count} Free ${count === 1 ? 'Demo' : 'Demos'}`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Subject Covered + Optional First Demo Slot & Welcome Note */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label
            htmlFor="teaching-plan-subject-input"
            className="block text-[11px] font-semibold text-zinc-300"
          >
            Subject Covered
          </label>
          <input
            id="teaching-plan-subject-input"
            data-testid="teaching-plan-subject-input"
            type="text"
            value={subjectCovered}
            onChange={e => {
              setSubjectCovered(e.target.value);
              if (errors.subjectCovered)
                setErrors(prev => ({ ...prev, subjectCovered: undefined }));
            }}
            placeholder="e.g., Physics, Chemistry, Mathematics"
            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 focus:border-amber-500 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          {errors.subjectCovered && (
            <p className="text-[11px] text-rose-400">{errors.subjectCovered}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="teaching-plan-demo-slot-input"
            className="block text-[11px] font-semibold text-zinc-300"
          >
            First Demo / Kickoff Slot (Optional)
          </label>
          <div className="relative">
            <CalendarClock className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="teaching-plan-demo-slot-input"
              data-testid="teaching-plan-demo-slot-input"
              type="text"
              value={firstDemoSlot}
              onChange={e => setFirstDemoSlot(e.target.value)}
              placeholder="e.g., Tomorrow, 7:30 PM IST"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 focus:border-amber-500 pl-8 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="teaching-plan-welcome-note"
          className="block text-[11px] font-semibold text-zinc-300"
        >
          Welcome Note to Learner (Optional)
        </label>
        <input
          id="teaching-plan-welcome-note"
          data-testid="teaching-plan-welcome-note"
          type="text"
          value={welcomeNote}
          onChange={e => setWelcomeNote(e.target.value)}
          placeholder="e.g., We will start with kinematics problem-solving in Demo #1 before deciding on paid sessions."
          className="w-full rounded-xl bg-zinc-950 border border-zinc-700 focus:border-amber-500 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
        />
      </div>

      {/* Live Terms Preview + Submit / Decline Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-800">
        <p className="text-[11px] text-zinc-300">
          Plan Preview:{' '}
          <strong className={mode === 'free' ? 'text-emerald-400' : 'text-amber-400'}>
            {previewSummary}
          </strong>
        </p>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="decline-request-btn"
            onClick={onDecline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Decline Request</span>
          </button>

          <button
            type="submit"
            data-testid="accept-send-teaching-plan-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Accept &amp; Send Teaching Plan</span>
          </button>
        </div>
      </div>
    </form>
  );
};
