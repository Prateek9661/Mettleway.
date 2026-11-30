import React, { useState, useMemo } from 'react';
import {
  BookOpen,
  CalendarClock,
  BookmarkCheck,
  Send,
  Target,
  X,
  Check,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { Tracker } from '../types';
import {
  MentorshipRequest,
  SyllabusCheckpointMeta,
  DoubtSessionMeta,
  formatThreadTimestamp,
  formatTeachingPlanBadge,
} from '../utils/mentorHubLogic';

interface StudyThreadPanelProps {
  thread: MentorshipRequest;
  viewerRole: 'student' | 'mentor';
  allTrackers: Tracker[];
  activeTracker: Tracker;
  messagesTestId: string;
  inputTestId: string;
  sendBtnTestId: string;
  onSendMessage: (payload: {
    text: string;
    kind?: 'text' | 'checkpoint' | 'session';
    checkpoint?: SyllabusCheckpointMeta;
    session?: DoubtSessionMeta;
  }) => void;
  onAcceptMentee?: () => void;
  onConfirmOrBookDemo?: () => void;
}

export const StudyThreadPanel: React.FC<StudyThreadPanelProps> = ({
  thread,
  viewerRole,
  allTrackers,
  activeTracker,
  messagesTestId,
  inputTestId,
  sendBtnTestId,
  onSendMessage,
  onAcceptMentee,
  onConfirmOrBookDemo,
}) => {
  const [draft, setDraft] = useState<string>('');
  const [activeTool, setActiveTool] = useState<'none' | 'checkpoint' | 'session'>('none');

  // Linked course lectures for syllabus checkpoint sharing
  const linkedCourse = useMemo(
    () => allTrackers.find(t => t.id === thread.courseId) || activeTracker,
    [allTrackers, thread.courseId, activeTracker]
  );

  const courseLessons = useMemo(() => {
    const items: Array<{
      id: string;
      lessonTitle: string;
      moduleTitle: string;
      completed: boolean;
    }> = [];
    linkedCourse.modules.forEach(mod => {
      mod.lessons.forEach(lesson => {
        items.push({
          id: lesson.id,
          lessonTitle: lesson.title,
          moduleTitle: mod.title,
          completed: Boolean(lesson.completed),
        });
      });
    });
    return items;
  }, [linkedCourse]);

  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    () => courseLessons.find(l => !l.completed)?.id || courseLessons[0]?.id || ''
  );
  const [checkpointNote, setCheckpointNote] = useState<string>('');

  // Doubt-clearing session scheduler fields
  const defaultDate = useMemo(() => {
    const tomorrow = new Date(Date.now() + 86400000);
    return tomorrow.toISOString().slice(0, 10);
  }, []);
  const [sessionDate, setSessionDate] = useState<string>(defaultDate);
  const [sessionTime, setSessionTime] = useState<string>('20:00');
  const [sessionTopic, setSessionTopic] = useState<string>('');
  const [toolError, setToolError] = useState<string>('');

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendMessage({ text: draft.trim(), kind: 'text' });
    setDraft('');
  };

  const handlePostCheckpoint = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen =
      courseLessons.find(l => l.id === selectedLessonId) || courseLessons[0];
    if (!chosen) return;
    const extra = checkpointNote.trim();
    const summaryText = extra
      ? `Syllabus Checkpoint — ${chosen.lessonTitle}: ${extra}`
      : `Syllabus Checkpoint — ${chosen.lessonTitle}`;

    onSendMessage({
      kind: 'checkpoint',
      text: summaryText,
      checkpoint: {
        courseTitle: linkedCourse.title,
        lessonTitle: chosen.lessonTitle,
        moduleTitle: chosen.moduleTitle,
        completed: chosen.completed,
      },
    });
    setCheckpointNote('');
    setActiveTool('none');
    setToolError('');
  };

  const handleScheduleSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionDate || !sessionTime || !sessionTopic.trim()) {
      setToolError('Please enter a date, time, and doubt-clearing topic.');
      return;
    }
    onSendMessage({
      kind: 'session',
      text: `Scheduled Doubt-Clearing Session (${sessionDate} at ${sessionTime}) — ${sessionTopic.trim()}`,
      session: {
        date: sessionDate,
        time: sessionTime,
        topic: sessionTopic.trim(),
      },
    });
    setSessionTopic('');
    setActiveTool('none');
    setToolError('');
  };

  return (
    <div className="flex flex-col justify-between min-h-[420px] max-h-[560px]">
      {/* Thread Header */}
      <div className="px-5 py-3.5 border-b border-zinc-800/80 bg-zinc-900/40 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <p className="text-xs font-bold text-white truncate">
            {viewerRole === 'mentor' ? (
              <>
                {thread.studentName}{' '}
                <span className="text-zinc-400 font-normal">
                  · {thread.studentRole}
                </span>
              </>
            ) : (
              thread.mentorName
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <BookOpen className="w-3 h-3 text-amber-400 shrink-0" />
              <span>
                {thread.requestedSubject ? `${thread.requestedSubject} · ` : ''}
                {thread.courseTitle}
              </span>
            </span>
            {thread.studyGoal && (
              <span className="inline-flex items-center gap-1 text-amber-300/90">
                <Target className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Goal: {thread.studyGoal}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {viewerRole === 'mentor' &&
            thread.status === 'pending' &&
            onAcceptMentee && (
              <button
                type="button"
                onClick={onAcceptMentee}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Accept Mentee</span>
              </button>
            )}
          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
            {thread.messages.length} msgs
          </span>
        </div>
      </div>

      {/* Pinned Mentorship Plan Card (Visible once mentor accepts with Free or Paid + Free Demo Classes terms) */}
      {thread.status === 'accepted' && thread.teachingPlan && (
        <div
          data-testid="pinned-mentorship-plan-card"
          className="px-5 py-3.5 border-b border-amber-500/35 bg-zinc-900/75 space-y-2 text-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Pinned Mentorship Plan</span>
                </span>
                <span className="text-[11px] text-zinc-400">
                  · Subject:{' '}
                  <strong className="text-white">
                    {thread.teachingPlan.subjectCovered}
                  </strong>
                </span>
              </div>
              <p
                data-testid="pinned-plan-terms-badge"
                className={`text-xs font-extrabold font-mono tabular-nums ${
                  thread.teachingPlan.mode === 'free'
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {formatTeachingPlanBadge(thread.teachingPlan)}
              </p>
              {thread.teachingPlan.firstDemoSlot && (
                <p className="text-[11px] text-zinc-300 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    First Demo / Kickoff Slot:{' '}
                    <strong className="text-white">
                      {thread.teachingPlan.firstDemoSlot}
                    </strong>
                  </span>
                </p>
              )}
              {thread.teachingPlan.welcomeNote && (
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  {thread.teachingPlan.welcomeNote}
                </p>
              )}
            </div>

            {/* Student Action CTA or Confirmation Status */}
            <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
              {viewerRole === 'student' && onConfirmOrBookDemo ? (
                thread.teachingPlan.mode === 'paid' &&
                thread.teachingPlan.freeDemoClasses > 0 ? (
                  thread.teachingPlan.bookedDemoCount === 0 ? (
                    <button
                      type="button"
                      data-testid="book-free-demo-btn"
                      onClick={onConfirmOrBookDemo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Book Free Demo Class #1</span>
                    </button>
                  ) : (
                    <div className="flex flex-col sm:items-end gap-1">
                      <span
                        data-testid="demo-booked-status"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 font-mono tabular-nums"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          Demo Class #{thread.teachingPlan.bookedDemoCount} of{' '}
                          {thread.teachingPlan.freeDemoClasses} Booked
                        </span>
                      </span>
                      {thread.teachingPlan.bookedDemoCount <
                        thread.teachingPlan.freeDemoClasses && (
                        <button
                          type="button"
                          data-testid="book-next-free-demo-btn"
                          onClick={onConfirmOrBookDemo}
                          className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline underline-offset-2 cursor-pointer"
                        >
                          Book Free Demo Class #
                          {thread.teachingPlan.bookedDemoCount + 1}
                        </button>
                      )}
                    </div>
                  )
                ) : !thread.teachingPlan.studentConfirmedAt ? (
                  <button
                    type="button"
                    data-testid="confirm-teaching-plan-btn"
                    onClick={onConfirmOrBookDemo}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirm Plan</span>
                  </button>
                ) : (
                  <span
                    data-testid="plan-confirmed-status"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Plan Confirmed · Active Mentorship</span>
                  </span>
                )
              ) : (
                <span className="text-[11px] font-semibold text-zinc-300 font-mono tabular-nums">
                  {thread.teachingPlan.bookedDemoCount > 0
                    ? `Student Booked Demo #${thread.teachingPlan.bookedDemoCount} / ${thread.teachingPlan.freeDemoClasses}`
                    : thread.teachingPlan.studentConfirmedAt
                      ? 'Student Confirmed Plan'
                      : 'Awaiting Student Confirmation'}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Messages Feed */}
      <div
        data-testid={messagesTestId}
        className="flex-1 overflow-y-auto p-5 space-y-3"
      >
        {thread.messages.map(msg => {
          const isMine = msg.senderRole === viewerRole;

          if (msg.kind === 'checkpoint' && msg.checkpoint) {
            return (
              <div
                key={msg.id}
                data-testid="thread-checkpoint-card"
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="max-w-[88%] rounded-xl bg-zinc-900 border border-amber-500/45 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3 text-[10px] text-amber-400 font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      <span>Syllabus Checkpoint · Shared by {msg.senderName}</span>
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {formatThreadTimestamp(msg.timestamp)}
                    </span>
                  </div>
                  <p className="font-bold text-white">{msg.checkpoint.lessonTitle}</p>
                  <p className="text-[11px] text-zinc-400">
                    {msg.checkpoint.courseTitle}
                    {msg.checkpoint.moduleTitle ? ` · ${msg.checkpoint.moduleTitle}` : ''}
                    {' · '}
                    <span
                      className={
                        msg.checkpoint.completed ? 'text-emerald-400' : 'text-amber-300'
                      }
                    >
                      {msg.checkpoint.completed ? 'Completed' : 'In Progress'}
                    </span>
                  </p>
                  {msg.text && msg.text !== `Syllabus Checkpoint — ${msg.checkpoint.lessonTitle}` && (
                    <p className="text-zinc-200 pt-1 border-t border-zinc-800/80">
                      {msg.text.replace(`Syllabus Checkpoint — ${msg.checkpoint.lessonTitle}: `, '')}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          if (msg.kind === 'session' && msg.session) {
            return (
              <div
                key={msg.id}
                data-testid="thread-session-card"
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="max-w-[88%] rounded-xl bg-zinc-900 border border-emerald-500/45 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3 text-[10px] text-emerald-400 font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Doubt-Clearing Session · Proposed by {msg.senderName}</span>
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {formatThreadTimestamp(msg.timestamp)}
                    </span>
                  </div>
                  <p className="font-bold text-white">{msg.session.topic}</p>
                  <p className="text-[11px] font-mono tabular-nums text-amber-300">
                    {msg.session.date} · {msg.session.time}
                  </p>
                </div>
              </div>
            );
          }

          if (msg.kind === 'plan') {
            return (
              <div
                key={msg.id}
                data-testid="thread-plan-event-card"
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="max-w-[90%] rounded-xl bg-zinc-900 border border-amber-500/45 p-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-3 text-[10px] text-amber-400 font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Mentorship Plan Update · {msg.senderName}</span>
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {formatThreadTimestamp(msg.timestamp)}
                    </span>
                  </div>
                  <p className="text-zinc-100 leading-relaxed">{msg.text}</p>
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
                  isMine
                    ? 'bg-amber-500 text-zinc-950 font-medium'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-100'
                }`}
              >
                <div className="flex items-center justify-between gap-3 text-[10px] opacity-80 mb-1">
                  <span className="font-bold">{msg.senderName}</span>
                  <span className="font-mono tabular-nums">
                    {formatThreadTimestamp(msg.timestamp)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap">{msg.text}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Tool Popovers: Share Syllabus Checkpoint OR Schedule Doubt Session */}
      {activeTool === 'checkpoint' && (
        <form
          onSubmit={handlePostCheckpoint}
          data-testid="checkpoint-tool-form"
          className="px-4 py-3 border-t border-zinc-800 bg-zinc-900/90 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-400 flex items-center gap-1.5">
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>Share Syllabus Checkpoint ({linkedCourse.title})</span>
            </span>
            <button
              type="button"
              aria-label="Close syllabus checkpoint picker"
              onClick={() => setActiveTool('none')}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              aria-label="Choose syllabus lecture"
              data-testid="checkpoint-lesson-select"
              value={selectedLessonId}
              onChange={e => setSelectedLessonId(e.target.value)}
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            >
              {courseLessons.map(lesson => (
                <option key={lesson.id} value={lesson.id}>
                  {lesson.completed ? '✓ ' : '○ '}
                  {lesson.lessonTitle}
                </option>
              ))}
            </select>
            <input
              type="text"
              data-testid="checkpoint-note-input"
              value={checkpointNote}
              onChange={e => setCheckpointNote(e.target.value)}
              placeholder="Optional note or question on this lecture..."
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              data-testid="post-checkpoint-btn"
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs cursor-pointer"
            >
              Share Checkpoint
            </button>
          </div>
        </form>
      )}

      {activeTool === 'session' && (
        <form
          onSubmit={handleScheduleSession}
          data-testid="session-tool-form"
          className="px-4 py-3 border-t border-zinc-800 bg-zinc-900/90 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-400 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Schedule 1-on-1 Doubt-Clearing Session</span>
            </span>
            <button
              type="button"
              aria-label="Close session scheduler"
              onClick={() => {
                setActiveTool('none');
                setToolError('');
              }}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="date"
              aria-label="Session date"
              data-testid="session-date-input"
              value={sessionDate}
              onChange={e => setSessionDate(e.target.value)}
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
            />
            <input
              type="time"
              aria-label="Session time"
              data-testid="session-time-input"
              value={sessionTime}
              onChange={e => setSessionTime(e.target.value)}
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              aria-label="Doubt session topic"
              data-testid="session-topic-input"
              value={sessionTopic}
              onChange={e => {
                setSessionTopic(e.target.value);
                if (toolError) setToolError('');
              }}
              placeholder="Topic (e.g., Hash Map Collisions)"
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>
          {toolError && <p className="text-[11px] text-rose-400">{toolError}</p>}
          <div className="flex justify-end">
            <button
              type="submit"
              data-testid="confirm-session-btn"
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs cursor-pointer"
            >
              Schedule Session
            </button>
          </div>
        </form>
      )}

      {/* Composer + Action Toolbar */}
      <div className="p-3.5 border-t border-zinc-800 bg-zinc-900/30 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid={`${viewerRole}-open-checkpoint-btn`}
            onClick={() => {
              setToolError('');
              setActiveTool(prev => (prev === 'checkpoint' ? 'none' : 'checkpoint'));
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              activeTool === 'checkpoint'
                ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300'
            }`}
          >
            <BookmarkCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>Share Syllabus Checkpoint</span>
          </button>
          <button
            type="button"
            data-testid={`${viewerRole}-open-session-btn`}
            onClick={() => {
              setToolError('');
              setActiveTool(prev => (prev === 'session' ? 'none' : 'session'));
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              activeTool === 'session'
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-emerald-500/50 hover:text-emerald-300'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
            <span>Schedule Doubt Session</span>
          </button>
        </div>

        <form onSubmit={handleSubmitText} className="flex items-center gap-2">
          <input
            type="text"
            data-testid={inputTestId}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={
              viewerRole === 'mentor'
                ? `Reply directly to ${thread.studentName}...`
                : `Message ${thread.mentorName} about ${thread.courseTitle}...`
            }
            aria-label={
              viewerRole === 'mentor'
                ? 'Reply to student mentorship thread'
                : 'Write a message to your mentor'
            }
            className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          <button
            type="submit"
            data-testid={sendBtnTestId}
            disabled={!draft.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{viewerRole === 'mentor' ? 'Reply' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
