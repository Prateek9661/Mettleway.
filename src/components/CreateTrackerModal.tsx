import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Youtube,
  Clock,
  Calendar,
  Check,
  AlertCircle,
  Loader2,
  BookOpen,
  ListVideo,
  Layers,
  CheckCircle2,
  Link2,
  Search,
} from 'lucide-react';
import {
  Tracker,
  DiscoveredPlaylistCandidate,
  PlaylistDiscoveryResult,
} from '../types';
import {
  buildDynamicTrackerFromInput,
  fetchYouTubeMetadataClientSide,
  parseYouTubeSourceUrl,
  PACING_PRESETS,
  DEFAULT_METTLEWAY_CLASS_TIME_24,
  DEFAULT_METTLEWAY_CLASS_DURATION_MINS,
  formatTime24To12Hour,
  buildMettlewayDailyClassCalendarUrl,
  saveMettlewaySchedule,
} from '../utils/studyWorkspaceLogic';
import {
  discoverYouTubePlaylist,
  importManualMultipleVideoUrls,
  buildTrackerFromVerifiedLessons,
  PLAYLIST_FALLBACK_MESSAGE,
  YouTubePlaylistSearchItem,
  YouTubeSearchOrder,
  MinPlaylistLengthFilter,
  DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
  detectSearchOrUrlMode,
  mergeUniquePlaylistPages,
} from '../utils/youtubePlaylistDiscovery';
import {
  YouTubeCourseSearchResults,
  QUICK_COURSE_SEARCH_TOPICS,
  fetchYouTubeCourseSearch,
  enrollSearchedPlaylistToTracker,
} from './YouTubeCourseSearchResults';

import { soundAlert } from '../utils/audioAlert';

interface CreateTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveTracker: (newTracker: Tracker, options?: { openScheduleModal?: boolean }) => void;
}

const POPULAR_COURSE_TEMPLATES = [
  {
    label: 'DBMS First Video (Smart Discovery)',
    topic: 'DBMS (Database Management Systems)',
    url: 'https://www.youtube.com/watch?v=kBdlM6hNDAE',
  },
  {
    label: 'Operating Systems (OS)',
    topic: 'Operating Systems (OS) Complete Course',
    url: 'https://www.youtube.com/watch?v=bkSWJJZNgf8',
  },
  {
    label: 'Python Full Course',
    topic: 'Python Programming & Automation Mastery',
    url: 'https://www.youtube.com/watch?v=7wnove7K-ZQ',
  },
  {
    label: "Striver's A2Z DSA",
    topic: "Striver's A2Z DSA Master Path",
    url: 'https://youtube.com/playlist?list=PLgUwDviBIf0oF6QL8m22w1hIDC1vJ_BHz',
  },
  {
    label: 'Full Stack Web Dev',
    topic: 'Full Stack Web Development (MERN Mastery)',
    url: 'https://youtube.com/playlist?list=PLu71SKxNbfoDqgPchmvIsL4hTnJIrtige',
  },
];

type FallbackImportMode = 'direct_playlist' | 'manual_multi_video';

export const CreateTrackerModal: React.FC<CreateTrackerModalProps> = ({
  isOpen,
  onClose,
  onSaveTracker,
}) => {
  const [courseTopic, setCourseTopic] = useState('');
  const [userEditedTopic, setUserEditedTopic] = useState(false);
  const [inputUrl, setInputUrl] = useState('');
  const [discoveryResult, setDiscoveryResult] = useState<PlaylistDiscoveryResult | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<DiscoveredPlaylistCandidate | null>(
    null
  );
  const [isDetectingUrl, setIsDetectingUrl] = useState(false);
  const [fallbackMode, setFallbackMode] = useState<FallbackImportMode>('direct_playlist');
  const [manualVideoUrlsText, setManualVideoUrlsText] = useState('');
  const [dailyMinutes, setDailyMinutes] = useState<number>(DEFAULT_METTLEWAY_CLASS_DURATION_MINS);
  const [scheduledTime, setScheduledTime] = useState<string>(DEFAULT_METTLEWAY_CLASS_TIME_24);
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5, 6]); // Mon-Sat
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [importProgressPercent, setImportProgressPercent] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loadingStep, setLoadingStep] = useState<string>('');
  const [inlineAlarmLocked, setInlineAlarmLocked] = useState<boolean>(false);

  // Dual-mode Search Courses vs Paste Playlist URL state
  const [inputMode, setInputMode] = useState<'search' | 'url'>('search');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [lastSearchedQuery, setLastSearchedQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<YouTubePlaylistSearchItem[]>([]);
  const [searchSource, setSearchSource] = useState<'youtube_api' | 'curated_fallback'>(
    'curated_fallback'
  );
  const [searchNotice, setSearchNotice] = useState<string | undefined>(undefined);
  const [searchNextPageToken, setSearchNextPageToken] = useState<string | null>(null);
  const [searchTotalResults, setSearchTotalResults] = useState<number>(0);
  const [searchOrder, setSearchOrder] = useState<YouTubeSearchOrder>('relevance');
  const [searchMinLectures, setSearchMinLectures] = useState<MinPlaylistLengthFilter>(0);
  const [isSearchingCourses, setIsSearchingCourses] = useState<boolean>(false);
  const [isLoadingMoreCourses, setIsLoadingMoreCourses] = useState<boolean>(false);
  const [enrollingPlaylistId, setEnrollingPlaylistId] = useState<string | null>(null);
  const searchRequestIdRef = useRef<number>(0);

  const parsedInputSource = React.useMemo(() => parseYouTubeSourceUrl(inputUrl.trim()), [inputUrl]);

  // Load curated YouTube playlists immediately when opening the Search Courses tab
  useEffect(() => {
    if (!isOpen || inputMode !== 'search' || searchResults.length > 0) return;
    let cancelled = false;
    const reqId = ++searchRequestIdRef.current;
    setIsSearchingCourses(true);
    fetchYouTubeCourseSearch('', {
      maxResults: DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
      order: searchOrder,
    }).then(resp => {
      if (cancelled || searchRequestIdRef.current !== reqId) return;
      setSearchResults(resp.results);
      setSearchSource(resp.source);
      setSearchNotice(resp.notice);
      setSearchNextPageToken(resp.nextPageToken ?? null);
      setSearchTotalResults(resp.totalResults);
      setLastSearchedQuery('');
      setIsSearchingCourses(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, inputMode, searchResults.length, searchOrder]);

  // Smart YouTube Playlist Discovery whenever user pastes/types a YouTube video or playlist URL
  useEffect(() => {
    const trimmed = inputUrl.trim();
    const parsed = parseYouTubeSourceUrl(trimmed);
    if (!parsed.isYouTube) {
      setDiscoveryResult(null);
      setSelectedCandidate(null);
      setIsDetectingUrl(false);
      return;
    }

    let cancelled = false;
    setIsDetectingUrl(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const timer = setTimeout(async () => {
      try {
        let result: PlaylistDiscoveryResult | null = null;
        try {
          const res = await fetch('/api/youtube/discover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: trimmed }),
          });
          const payload = await res.json();
          if (payload?.data) {
            result = payload.data as PlaylistDiscoveryResult;
          }
        } catch {
          result = await discoverYouTubePlaylist({ inputUrl: trimmed });
        }

        if (!result) {
          result = await discoverYouTubePlaylist({ inputUrl: trimmed });
        }

        if (cancelled) return;
        setIsDetectingUrl(false);
        setDiscoveryResult(result);

        if (
          (result.status === 'playlist_found' || result.status === 'multiple_playlists_found') &&
          result.selectedPlaylist
        ) {
          setSelectedCandidate(result.selectedPlaylist);
          if (!userEditedTopic) {
            setCourseTopic(result.selectedPlaylist.title);
          }
        } else {
          setSelectedCandidate(null);
          if (!userEditedTopic) {
            const realDetectedTitle =
              result.videoMetadata?.title &&
              !result.videoMetadata.title.startsWith('YouTube Video (')
                ? result.videoMetadata.topic || result.videoMetadata.title
                : '';
            setCourseTopic(realDetectedTitle);
          }
        }
      } catch {
        if (!cancelled) {
          setIsDetectingUrl(false);
        }
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [inputUrl, userEditedTopic]);

  if (!isOpen) return null;

  const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const toggleDay = (dayIndex: number) => {
    setSelectedDays(prev =>
      prev.includes(dayIndex) ? prev.filter(d => d !== dayIndex) : [...prev, dayIndex].sort()
    );
  };

  const handleSelectQuickTemplate = (tpl: { label: string; topic: string; url: string }) => {
    setCourseTopic(tpl.topic);
    setUserEditedTopic(true);
    setInputUrl(tpl.url);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleRunCourseSearch = async (
    overrideQuery?: string,
    overrideOrder?: YouTubeSearchOrder
  ) => {
    const q = (overrideQuery !== undefined ? overrideQuery : searchQuery).trim();
    if (q && detectSearchOrUrlMode(q) === 'url') {
      setInputMode('url');
      setInputUrl(q);
      setErrorMsg(null);
      return;
    }
    const activeOrder = overrideOrder ?? searchOrder;
    const reqId = ++searchRequestIdRef.current;

    setErrorMsg(null);
    setIsSearchingCourses(true);
    setIsLoadingMoreCourses(false);
    setSearchNextPageToken(null);

    const resp = await fetchYouTubeCourseSearch(q, {
      maxResults: DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
      order: activeOrder,
    });
    if (searchRequestIdRef.current !== reqId) return;

    setSearchResults(resp.results);
    setSearchSource(resp.source);
    setSearchNotice(resp.notice);
    setSearchNextPageToken(resp.nextPageToken ?? null);
    setSearchTotalResults(resp.totalResults);
    setLastSearchedQuery(q);
    setIsSearchingCourses(false);
  };

  const handleLoadMoreCourses = async () => {
    if (!searchNextPageToken || isLoadingMoreCourses || isSearchingCourses) return;
    const reqId = searchRequestIdRef.current;
    setIsLoadingMoreCourses(true);

    try {
      const resp = await fetchYouTubeCourseSearch(lastSearchedQuery, {
        maxResults: DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
        pageToken: searchNextPageToken,
        order: searchOrder,
      });
      if (searchRequestIdRef.current !== reqId) return;

      setSearchResults(prev => mergeUniquePlaylistPages(prev, resp.results));
      setSearchNextPageToken(resp.nextPageToken ?? null);
      if (resp.totalResults > 0) {
        setSearchTotalResults(prev => Math.max(prev, resp.totalResults));
      }
      setSearchSource(resp.source);
      setSearchNotice(resp.notice);
    } finally {
      if (searchRequestIdRef.current === reqId) {
        setIsLoadingMoreCourses(false);
      }
    }
  };

  const handleSearchOrderChange = (nextOrder: YouTubeSearchOrder) => {
    setSearchOrder(nextOrder);
    handleRunCourseSearch(lastSearchedQuery, nextOrder);
  };

  const handleEnrollSearchedPlaylist = async (playlist: YouTubePlaylistSearchItem) => {
    setErrorMsg(null);
    setEnrollingPlaylistId(playlist.playlistId);
    try {
      const tracker = await enrollSearchedPlaylistToTracker(playlist, {
        dailyMinutes,
        scheduledTime,
        studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
      });
      onSaveTracker(tracker, { openScheduleModal: true });
      resetAndClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to import selected YouTube playlist.');
    } finally {
      setEnrollingPlaylistId(null);
    }
  };

  const resetAndClose = () => {
    setCourseTopic('');
    setUserEditedTopic(false);
    setInputUrl('');
    setDiscoveryResult(null);
    setSelectedCandidate(null);
    setManualVideoUrlsText('');
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(false);
    setImportProgressPercent(0);
    setEnrollingPlaylistId(null);
    onClose();
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = inputUrl.trim();
    const trimmedTopic = courseTopic.trim();
    const uniqueTrackerId = `tracker-${Date.now()}`;

    // Case 1: User is in Manual Multiple-Video URL Import mode
    if (
      discoveryResult?.status === 'no_playlist_found' &&
      fallbackMode === 'manual_multi_video'
    ) {
      if (!manualVideoUrlsText.trim()) {
        setErrorMsg('Please paste at least 2 YouTube video URLs (one per line) to import.');
        return;
      }

      setErrorMsg(null);
      setIsLoading(true);
      setImportProgressPercent(25);
      setLoadingStep('Validating & deduplicating manual YouTube video URLs...');

      try {
        setImportProgressPercent(65);
        const imported = await importManualMultipleVideoUrls({
          rawUrls: manualVideoUrlsText,
          courseTitle: trimmedTopic || discoveryResult.videoMetadata?.topic || 'Custom Programming Course',
        });

        if (!imported.success || imported.lessons.length < 2) {
          setErrorMsg(imported.message);
          setIsLoading(false);
          setImportProgressPercent(0);
          return;
        }

        setImportProgressPercent(95);
        setLoadingStep(`Importing ${imported.lessons.length} unique lessons in order...`);

        const manualTracker = buildTrackerFromVerifiedLessons({
          lessons: imported.lessons,
          playlistId: null,
          courseTitle: trimmedTopic || imported.inferredTitle,
          instructor: imported.inferredInstructor,
          category: imported.inferredCategory,
          sourceUrl: imported.lessons[0].videoUrl,
          dailyMinutes,
          scheduledTime,
          studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
          trackerId: uniqueTrackerId,
        });

        setImportProgressPercent(100);
        setSuccessMsg(`Imported ${imported.lessons.length} unique lessons!`);
        onSaveTracker(manualTracker, { openScheduleModal: true });
        resetAndClose();
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to import manual video URLs.');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (!trimmedUrl && !trimmedTopic) {
      setErrorMsg('Please enter a YouTube playlist/video link or a course topic.');
      return;
    }

    // Critical Bug Prevention: Never pretend a complete playlist has been found when only 1 video is available
    if (parsedInputSource.isYouTube && discoveryResult?.status === 'no_playlist_found') {
      setErrorMsg(PLAYLIST_FALLBACK_MESSAGE);
      return;
    }

    if (parsedInputSource.isYouTube && discoveryResult?.status === 'error') {
      setErrorMsg(discoveryResult.message || 'Unable to import this YouTube video.');
      return;
    }

    // Case 2: A verified playlist candidate was discovered or selected by the user
    if (selectedCandidate && selectedCandidate.lessons.length >= 2) {
      setErrorMsg(null);
      setIsLoading(true);
      setImportProgressPercent(35);
      setLoadingStep(
        `Verifying ${selectedCandidate.lessons.length} playlist items & deduplicating video IDs...`
      );

      try {
        setImportProgressPercent(85);
        const resolvedCourseTitle =
          trimmedTopic &&
          !selectedCandidate.title.toLowerCase().includes(trimmedTopic.toLowerCase())
            ? `${trimmedTopic}: ${selectedCandidate.title}`
            : selectedCandidate.title;

        const verifiedTracker = buildTrackerFromVerifiedLessons({
          lessons: selectedCandidate.lessons,
          playlistId: selectedCandidate.playlistId,
          courseTitle: resolvedCourseTitle,
          instructor: selectedCandidate.channelTitle,
          category: discoveryResult?.videoMetadata?.category,
          sourceUrl: `https://www.youtube.com/playlist?list=${selectedCandidate.playlistId}`,
          dailyMinutes,
          scheduledTime,
          studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
          trackerId: uniqueTrackerId,
        });

        setImportProgressPercent(100);
        onSaveTracker(verifiedTracker, { openScheduleModal: true });
        resetAndClose();
        return;
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to build course tracker from playlist.');
        setIsLoading(false);
        return;
      }
    }

    const effectiveUrl = trimmedUrl || trimmedTopic;
    const effectiveTopic = trimmedTopic || '';

    setErrorMsg(null);
    setIsLoading(true);
    setImportProgressPercent(25);
    setLoadingStep('Searching YouTube playlists & verifying lesson order...');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6500);

      const response = await fetch('/api/extract-resource', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: effectiveUrl,
          rawTopic: effectiveTopic,
          dailyMinutes,
          scheduledTime,
          studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
          selectedPlaylistId: selectedCandidate?.playlistId,
          requireVerifiedPlaylist: parsedInputSource.isYouTube,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setImportProgressPercent(75);
      setLoadingStep('Structuring day-by-day modules, exercises, and YouTube links...');

      const result = await response.json();

      if (result.status === 'no_playlist_found') {
        if (result.discovery) {
          setDiscoveryResult(result.discovery);
        }
        setErrorMsg(PLAYLIST_FALLBACK_MESSAGE);
        setIsLoading(false);
        setImportProgressPercent(0);
        return;
      }

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to extract syllabus');
      }

      const newTracker = buildDynamicTrackerFromInput({
        inputUrl: effectiveUrl,
        rawTopic: effectiveTopic,
        extractedData: result.data,
        dailyMinutes,
        scheduledTime,
        studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
        trackerId: uniqueTrackerId,
      });

      setImportProgressPercent(100);
      onSaveTracker(newTracker, { openScheduleModal: true });
      resetAndClose();
    } catch (err: any) {
      if (parsedInputSource.isYouTube) {
        const fallbackDiscovery = await discoverYouTubePlaylist({ inputUrl: effectiveUrl });
        setDiscoveryResult(fallbackDiscovery);
        if (fallbackDiscovery.status === 'no_playlist_found') {
          setErrorMsg(PLAYLIST_FALLBACK_MESSAGE);
          setIsLoading(false);
          setImportProgressPercent(0);
          return;
        }
        if (fallbackDiscovery.selectedPlaylist) {
          const tracker = buildTrackerFromVerifiedLessons({
            lessons: fallbackDiscovery.selectedPlaylist.lessons,
            playlistId: fallbackDiscovery.selectedPlaylist.playlistId,
            courseTitle:
              effectiveTopic || fallbackDiscovery.selectedPlaylist.title,
            instructor: fallbackDiscovery.selectedPlaylist.channelTitle,
            category: fallbackDiscovery.videoMetadata?.category,
            sourceUrl: `https://www.youtube.com/playlist?list=${fallbackDiscovery.selectedPlaylist.playlistId}`,
            dailyMinutes,
            scheduledTime,
            studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
            trackerId: uniqueTrackerId,
          });
          onSaveTracker(tracker, { openScheduleModal: true });
          resetAndClose();
          return;
        }
      }

      const clientMeta = await fetchYouTubeMetadataClientSide(effectiveUrl);
      const dynamicTracker = buildDynamicTrackerFromInput({
        inputUrl: effectiveUrl,
        rawTopic: effectiveTopic || clientMeta?.title || '',
        extractedData: clientMeta || undefined,
        dailyMinutes,
        scheduledTime,
        studyDays: selectedDays.length > 0 ? selectedDays : [1, 2, 3, 4, 5, 6],
        trackerId: uniqueTrackerId,
      });

      onSaveTracker(dynamicTracker, { openScheduleModal: true });
      resetAndClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full p-6 space-y-5 relative max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-zinc-950 text-amber-400 rounded-xl border border-amber-500/30">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                Add Course to Mettleway<span className="text-amber-500">.</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Search YouTube playlists directly or paste any playlist URL to lock your daily class.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dual-Mode Toggle: Search Courses vs Paste Playlist URL */}
        <div
          role="tablist"
          aria-label="Course discovery mode"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={inputMode === 'search'}
            data-testid="create-mode-search-tab"
            onClick={() => {
              setInputMode('search');
              setErrorMsg(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              inputMode === 'search'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
            }`}
          >
            <span>🔍 Search Courses</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inputMode === 'url'}
            data-testid="create-mode-url-tab"
            onClick={() => {
              setInputMode('url');
              setErrorMsg(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              inputMode === 'url'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
            }`}
          >
            <span>🔗 Paste Playlist URL</span>
          </button>
        </div>

        {errorMsg && (
          <div
            data-testid="playlist-discovery-error"
            className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* TAB 1: IN-APP YOUTUBE COURSE SEARCH (OBSIDIAN DARK) */}
        {inputMode === 'search' ? (
          <div
            data-testid="create-modal-search-panel"
            className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 sm:p-5 space-y-4 text-zinc-100"
          >
            <form
              onSubmit={e => {
                e.preventDefault();
                handleRunCourseSearch();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="text"
                  data-testid="create-modal-search-input"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onPaste={e => {
                    const pasted = e.clipboardData?.getData('text') || '';
                    if (pasted.trim() && detectSearchOrUrlMode(pasted) === 'url') {
                      e.preventDefault();
                      setInputMode('url');
                      setInputUrl(pasted.trim());
                    }
                  }}
                  placeholder="Search topics: Python Full Course, React JS, DSA, DBMS..."
                  className="w-full text-xs sm:text-sm pl-10 pr-3 py-2.5 bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-xl text-zinc-100 placeholder-zinc-400 focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                data-testid="create-modal-search-submit"
                disabled={isSearchingCourses}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
              >
                {isSearchingCourses ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Search YouTube</span>
              </button>
            </form>

            {/* Quick topic picks */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-zinc-400 mr-1">
                Quick topics:
              </span>
              {QUICK_COURSE_SEARCH_TOPICS.slice(0, 6).map(topic => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setSearchQuery(topic);
                    handleRunCourseSearch(topic);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    lastSearchedQuery.toLowerCase() === topic.toLowerCase()
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300'
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>

            {/* Discovered YouTube Playlists Grid */}
            <YouTubeCourseSearchResults
              results={searchResults}
              isLoading={isSearchingCourses}
              isLoadingMore={isLoadingMoreCourses}
              enrollingPlaylistId={enrollingPlaylistId}
              query={lastSearchedQuery}
              source={searchSource}
              notice={searchNotice}
              totalResults={searchTotalResults}
              nextPageToken={searchNextPageToken}
              onLoadMore={handleLoadMoreCourses}
              sortOrder={searchOrder}
              onSortOrderChange={handleSearchOrderChange}
              minLectures={searchMinLectures}
              onMinLecturesChange={setSearchMinLectures}
              onEnrollPlaylist={handleEnrollSearchedPlaylist}
              columns={2}
            />
          </div>
        ) : (
        <form onSubmit={handleGenerate} className="space-y-4">
          {/* Resource URL input */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              YouTube Video URL or Playlist Link
            </label>
            <div className="relative">
              <Youtube className="w-4 h-4 text-rose-500 absolute left-3.5 top-3" />
              <input
                type="text"
                value={inputUrl}
                onChange={e => setInputUrl(e.target.value)}
                placeholder="Paste first video URL (e.g. https://www.youtube.com/watch?v=...) or playlist URL"
                className="w-full text-xs pl-10 pr-3 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-slate-900"
                disabled={isLoading}
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Smart Playlist Discovery automatically identifies the channel &amp; complete course playlist from a single video link, verifies membership, and imports every lesson in order.
            </p>

            {/* Loading animation while searching playlists */}
            {isDetectingUrl && (
              <div
                data-testid="playlist-searching-indicator"
                className="mt-2.5 px-3.5 py-3 rounded-xl bg-indigo-50/80 border border-indigo-200 text-xs flex items-center gap-2.5"
              >
                <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                <div>
                  <div className="font-semibold text-indigo-900">
                    Smart Playlist Discovery in progress...
                  </div>
                  <div className="text-[11px] text-indigo-700">
                    Extracting video ID, querying channel playlists &amp; verifying video membership...
                  </div>
                </div>
              </div>
            )}

            {/* Multiple Playlists Selection List (Scenario C) */}
            {!isDetectingUrl &&
              discoveryResult?.status === 'multiple_playlists_found' &&
              Array.isArray(discoveryResult.candidates) &&
              discoveryResult.candidates.length > 1 && (
                <div
                  data-testid="multiple-playlists-selector"
                  className="mt-3 p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-amber-700" />
                      Multiple Matching Playlists Found ({discoveryResult.candidates.length})
                    </span>
                    <span className="text-[11px] text-amber-700 font-medium">
                      Select the playlist to import
                    </span>
                  </div>
                  <div className="space-y-2">
                    {discoveryResult.candidates.map(cand => {
                      const isSelected = selectedCandidate?.playlistId === cand.playlistId;
                      return (
                        <button
                          key={cand.playlistId}
                          type="button"
                          onClick={() => {
                            setSelectedCandidate(cand);
                            if (!userEditedTopic) {
                              setCourseTopic(cand.title);
                            }
                          }}
                          className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                            isSelected
                              ? 'bg-white border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
                              : 'bg-white/70 border-amber-200 hover:border-indigo-300'
                          }`}
                        >
                          <img
                            src={cand.thumbnail}
                            alt={cand.title}
                            className="w-16 h-10 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-100"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {cand.title}
                            </div>
                            <div className="text-[11px] text-slate-600 flex items-center gap-2 mt-0.5">
                              <span>{cand.channelTitle}</span>
                              <span>·</span>
                              <span className="font-semibold text-indigo-700">
                                {cand.itemCount} lessons
                              </span>
                              <span>·</span>
                              <span className="text-emerald-700 font-mono">
                                {cand.relevanceScore}% match
                              </span>
                            </div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'border border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* Playlist Preview Card (Scenarios A, B, C, E) */}
            {!isDetectingUrl && selectedCandidate && selectedCandidate.lessons.length >= 2 && (
              <div
                data-testid="playlist-preview-card"
                className="mt-3 p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-2.5"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={selectedCandidate.thumbnail}
                    alt={selectedCandidate.title}
                    className="w-20 h-13 object-cover rounded-lg border border-emerald-200 shrink-0 bg-slate-100"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Verified Playlist Ready to Import
                      </span>
                      <span className="text-[11px] font-bold font-mono text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                        {selectedCandidate.itemCount} Lessons
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {selectedCandidate.title}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Channel: <strong>{selectedCandidate.channelTitle}</strong> · Every lesson has a unique video ID &amp; sequential order
                    </div>
                  </div>
                </div>

                {/* Preview first 4 sequential lessons to confirm unique video IDs */}
                <div className="bg-white/90 rounded-lg border border-emerald-200/80 p-2 space-y-1 max-h-28 overflow-y-auto">
                  {selectedCandidate.lessons.slice(0, 5).map(les => (
                    <div
                      key={les.videoId}
                      className="flex items-center justify-between text-[11px] text-slate-700 gap-2"
                    >
                      <span className="truncate">
                        <strong className="font-mono text-indigo-700">
                          #{les.playlistPosition}
                        </strong>{' '}
                        {les.title}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        id:{les.videoId}
                      </span>
                    </div>
                  ))}
                  {selectedCandidate.lessons.length > 5 && (
                    <div className="text-[10px] text-slate-500 font-medium pt-0.5">
                      + {selectedCandidate.lessons.length - 5} more sequential lessons ready to import...
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Fallback Mechanism when original playlist cannot be discovered (Scenario D) */}
            {!isDetectingUrl && discoveryResult?.status === 'no_playlist_found' && (
              <div
                data-testid="playlist-fallback-panel"
                className="mt-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-3"
              >
                <div className="flex items-start gap-2 text-amber-900 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{PLAYLIST_FALLBACK_MESSAGE}</span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFallbackMode('direct_playlist')}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      fallbackMode === 'direct_playlist'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Direct Playlist URL Import
                  </button>
                  <button
                    type="button"
                    onClick={() => setFallbackMode('manual_multi_video')}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      fallbackMode === 'manual_multi_video'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <ListVideo className="w-3.5 h-3.5" />
                    Manual Multiple-Video URLs
                  </button>
                </div>

                {fallbackMode === 'direct_playlist' ? (
                  <div className="text-[11px] text-amber-800 bg-white/80 p-2.5 rounded-lg border border-amber-200/80">
                    Copy the full playlist URL from YouTube (containing{' '}
                    <code className="font-mono font-bold">?list=PL...</code>) and paste it in the URL field above.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Paste Multiple YouTube Video URLs (one URL per line, in lesson order):
                    </label>
                    <textarea
                      rows={4}
                      value={manualVideoUrlsText}
                      onChange={e => setManualVideoUrlsText(e.target.value)}
                      placeholder={
                        'https://www.youtube.com/watch?v=kBdlM6hNDAE\nhttps://www.youtube.com/watch?v=3EJlovevfcA\nhttps://www.youtube.com/watch?v=pDX4NR4eQf3'
                      }
                      className="w-full text-xs p-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono text-slate-900"
                    />
                    <p className="text-[10px] text-slate-500">
                      Each lesson will be assigned its own unique videoId, title, thumbnail, and playlist position. Duplicate video IDs are automatically removed.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Course Title / Subject Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Course Name or Subject (Optional — auto-detected from YouTube URL if left blank)
            </label>
            <div className="relative">
              <BookOpen className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={courseTopic}
                onChange={e => {
                  setCourseTopic(e.target.value);
                  setUserEditedTopic(true);
                }}
                placeholder="e.g. DBMS, Operating Systems, Python Full Course"
                className="w-full text-xs pl-10 pr-3 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-slate-900"
                disabled={isLoading}
              />
            </div>
          </div>

          {/* Preset fast picks */}
          <div>
            <span className="block text-xs text-slate-500 mb-2">Or auto-fill a popular study track:</span>
            <div className="flex flex-wrap gap-2">
              {POPULAR_COURSE_TEMPLATES.map(tpl => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => handleSelectQuickTemplate(tpl)}
                  className="px-2.5 py-1 text-xs border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 rounded-lg text-slate-700 transition-colors cursor-pointer text-left"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mettleway. Accountability Section: Lock Your Daily Class Schedule */}
          <div
            data-testid="create-modal-lock-schedule-card"
            className="p-4 rounded-2xl bg-zinc-950 border border-amber-500/40 text-zinc-100 space-y-3.5 shadow-md"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-amber-400 tracking-tight">
                  Lock Your Daily Class Schedule
                </h3>
                <span className="text-[11px] font-mono font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md">
                  {formatTime24To12Hour(scheduledTime)} · {dailyMinutes} mins
                </span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                YouTube courses fail without discipline. Treat Mettleway. like a live paid course.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Time Selector (Default: 04:00 PM / 16:00) */}
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1 flex items-center justify-between">
                  <span>Daily Class Time</span>
                  <span className="font-mono text-amber-400">
                    {formatTime24To12Hour(scheduledTime)}
                  </span>
                </label>
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={e => {
                    const nextTime = e.target.value;
                    setScheduledTime(nextTime);
                    saveMettlewaySchedule({
                      scheduledTime24: nextTime,
                      durationMinutes: dailyMinutes,
                      courseName:
                        courseTopic.trim() ||
                        selectedCandidate?.title ||
                        "Striver's A2Z DSA Master Path",
                    });
                  }}
                  className="w-full text-xs p-2.5 bg-zinc-900 border border-zinc-700 text-white rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none font-mono font-bold"
                  disabled={isLoading}
                />
              </div>

              {/* Duration Selector (Default: 60 mins) */}
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1 flex items-center justify-between">
                  <span>Class Duration</span>
                  <span className="font-mono text-amber-400">{dailyMinutes} mins</span>
                </label>
                <select
                  value={dailyMinutes}
                  onChange={e => {
                    const nextMins = parseInt(e.target.value, 10);
                    setDailyMinutes(nextMins);
                    saveMettlewaySchedule({
                      scheduledTime24: scheduledTime,
                      durationMinutes: nextMins,
                      courseName:
                        courseTopic.trim() ||
                        selectedCandidate?.title ||
                        "Striver's A2Z DSA Master Path",
                    });
                  }}
                  className="w-full text-xs p-2.5 bg-zinc-900 border border-zinc-700 text-white rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none font-bold cursor-pointer"
                  disabled={isLoading}
                >
                  <option value={30}>30 mins (After-Work Sprint)</option>
                  <option value={45}>45 mins (Focused Session)</option>
                  <option value={60}>60 mins (Default Live Class)</option>
                  <option value={90}>90 mins (Deep Practice)</option>
                  <option value={120}>120 mins (2-Hour Bootcamp)</option>
                </select>
              </div>
            </div>

            {/* Flexible Pacing Presets */}
            <div className="flex flex-wrap gap-1.5">
              {PACING_PRESETS.map(preset => (
                <button
                  key={preset.mode}
                  type="button"
                  onClick={() => {
                    setDailyMinutes(preset.dailyMinutesTarget);
                    setScheduledTime(preset.preferredTime);
                    setSelectedDays([...preset.studyDays]);
                    saveMettlewaySchedule({
                      scheduledTime24: preset.preferredTime,
                      durationMinutes: preset.dailyMinutesTarget,
                    });
                  }}
                  className="px-2.5 py-1 text-[11px] border border-zinc-700 bg-zinc-900 hover:border-amber-500/60 hover:text-amber-300 rounded-lg text-zinc-300 transition-colors cursor-pointer"
                >
                  {preset.label} ({preset.dailyMinutesTarget}m)
                </button>
              ))}
            </div>

            {/* Direct Google Calendar Sync Link (Opens in New Tab & Saves Schedule) */}
            <a
              href={buildMettlewayDailyClassCalendarUrl({
                courseName:
                  courseTopic.trim() ||
                  selectedCandidate?.title ||
                  "Striver's A2Z DSA Master Path",
                scheduledTime24: scheduledTime,
                durationMinutes: dailyMinutes,
              })}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                soundAlert.playSessionAlertChime();
                saveMettlewaySchedule({
                  scheduledTime24: scheduledTime,
                  durationMinutes: dailyMinutes,
                  courseName:
                    courseTopic.trim() ||
                    selectedCandidate?.title ||
                    "Striver's A2Z DSA Master Path",
                });
                setInlineAlarmLocked(true);
              }}
              className="w-full py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer text-center shadow-sm"
            >
              <span>
                {inlineAlarmLocked
                  ? `✓ Synced to Google Calendar for ${formatTime24To12Hour(scheduledTime)} (${dailyMinutes}m)`
                  : '📅 Sync Daily Class to Google Calendar (Set Phone Alarms)'}
              </span>
            </a>

            <span className="text-[11px] text-zinc-400 block">
              (Opens Google Calendar with daily phone alarms at {formatTime24To12Hour(scheduledTime)})
            </span>
          </div>

          {/* Study Days Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Active Study Days</span>
            </label>
            <div className="grid grid-cols-7 gap-1.5">
              {dayLabels.map((label, idx) => {
                const isSelected = selectedDays.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Import progress bar & loading status */}
          {isLoading && (
            <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-xl space-y-2 text-xs text-indigo-700">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  {loadingStep || 'Importing playlist lessons...'}
                </span>
                <span className="font-mono font-bold">{importProgressPercent}%</span>
              </div>
              <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${Math.max(10, importProgressPercent)}%` }}
                />
              </div>
            </div>
          )}

          {/* Submit button */}
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={resetAndClose}
              disabled={isLoading}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Importing Course...</span>
                </>
              ) : selectedCandidate ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Confirm &amp; Import {selectedCandidate.itemCount} Lessons</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Build My Personalized Tracker</span>
                </>
              )}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
};
