import React, { useMemo, useState } from 'react';
import {
  Search,
  Youtube,
  Loader2,
  CalendarClock,
  BookOpen,
  ArrowUpDown,
  ListFilter,
  ChevronDown,
} from 'lucide-react';
import { Tracker, PlaylistDiscoveryResult } from '../types';
import {
  YouTubePlaylistSearchItem,
  YouTubeCourseSearchResponse,
  YouTubeSearchOrder,
  MinPlaylistLengthFilter,
  DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
  normalizeSearchMaxResults,
  normalizeSearchOrder,
  getPlaylistLectureCount,
  filterPlaylistsByMinLength,
  formatTotalResultsCount,
  searchCuratedYouTubePlaylistsPaginated,
  discoverYouTubePlaylist,
  buildTrackerFromVerifiedLessons,
} from '../utils/youtubePlaylistDiscovery';
import { buildDynamicTrackerFromInput } from '../utils/studyWorkspaceLogic';

export const QUICK_COURSE_SEARCH_TOPICS = [
  'Python Full Course',
  'React JS',
  'DSA',
  'DBMS',
  'System Design',
  'Operating Systems',
  'Machine Learning',
  'Docker DevOps',
];

export interface FetchYouTubeCourseSearchOptions {
  maxResults?: number;
  pageToken?: string;
  order?: YouTubeSearchOrder;
}

/**
 * Calls server-side `/api/youtube/search` (which uses YouTube Data API v3 `search.list` +
 * `playlists.list` `contentDetails.itemCount` + curated fallback), with client-side fallback
 * if the network request itself fails.
 */
export async function fetchYouTubeCourseSearch(
  query: string,
  options?: FetchYouTubeCourseSearchOptions
): Promise<YouTubeCourseSearchResponse> {
  const cleanQuery = String(query || '').trim().slice(0, 120);
  const maxResults = normalizeSearchMaxResults(
    options?.maxResults ?? DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS
  );
  const order = normalizeSearchOrder(options?.order);
  const pageToken = String(options?.pageToken || '').trim().slice(0, 128);

  try {
    const params = new URLSearchParams({
      q: cleanQuery,
      maxResults: String(maxResults),
      order,
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const res = await fetch(`/api/youtube/search?${params.toString()}`);
    if (res.ok) {
      const payload = await res.json();
      if (payload && Array.isArray(payload.results)) {
        const results = payload.results as YouTubePlaylistSearchItem[];
        const rawTotal = Number(payload.totalResults);
        const totalResults =
          Number.isFinite(rawTotal) && rawTotal >= results.length
            ? Math.floor(rawTotal)
            : results.length;
        const nextToken =
          typeof payload.nextPageToken === 'string' && payload.nextPageToken.trim()
            ? payload.nextPageToken.trim()
            : null;

        return {
          query: cleanQuery,
          source:
            payload.source === 'youtube_api' ? 'youtube_api' : 'curated_fallback',
          notice: typeof payload.notice === 'string' ? payload.notice : undefined,
          results,
          nextPageToken: nextToken,
          totalResults,
          order: normalizeSearchOrder(payload.order || order),
        };
      }
    }
  } catch {
    // Fall back cleanly to curated local catalog
  }

  const fallbackPage = searchCuratedYouTubePlaylistsPaginated({
    query: cleanQuery,
    maxResults,
    pageToken,
    order,
  });

  return {
    query: cleanQuery,
    source: 'curated_fallback',
    notice: 'Showing Mettleway. curated playlists ready for instant enrollment.',
    results: fallbackPage.results,
    nextPageToken: fallbackPage.nextPageToken,
    totalResults: fallbackPage.totalResults,
    order,
  };
}

/**
 * Imports a discovered YouTube playlist into a full Mettleway. course roadmap Tracker
 * so the learner can immediately lock their daily class schedule.
 */
export async function enrollSearchedPlaylistToTracker(
  playlist: YouTubePlaylistSearchItem,
  options?: {
    dailyMinutes?: number;
    scheduledTime?: string;
    studyDays?: number[];
  }
): Promise<Tracker> {
  const playlistUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(
    playlist.playlistId
  )}`;
  const dailyMinutes = options?.dailyMinutes ?? 60;
  const scheduledTime = options?.scheduledTime ?? '16:00';
  const studyDays =
    options?.studyDays && options.studyDays.length > 0
      ? options.studyDays
      : [1, 2, 3, 4, 5, 6];
  const trackerId = `tracker-${Date.now()}`;

  let discovery: PlaylistDiscoveryResult | null = null;
  try {
    const res = await fetch('/api/youtube/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: playlistUrl,
        selectedPlaylistId: playlist.playlistId,
      }),
    });
    const payload = await res.json().catch(() => null);
    if (payload?.data) {
      discovery = payload.data as PlaylistDiscoveryResult;
    }
  } catch {
    // Fallback to local discovery
  }

  if (!discovery) {
    try {
      discovery = await discoverYouTubePlaylist({
        inputUrl: playlistUrl,
        selectedPlaylistId: playlist.playlistId,
      });
    } catch {
      discovery = null;
    }
  }

  if (
    discovery &&
    (discovery.status === 'playlist_found' ||
      discovery.status === 'multiple_playlists_found') &&
    discovery.selectedPlaylist &&
    discovery.selectedPlaylist.lessons.length >= 2
  ) {
    return buildTrackerFromVerifiedLessons({
      lessons: discovery.selectedPlaylist.lessons,
      playlistId: playlist.playlistId,
      courseTitle: playlist.title || discovery.selectedPlaylist.title,
      instructor: playlist.channelTitle || discovery.selectedPlaylist.channelTitle,
      category: playlist.category || discovery.videoMetadata?.category,
      sourceUrl: playlistUrl,
      dailyMinutes,
      scheduledTime,
      studyDays,
      trackerId,
    });
  }

  // Fallback if a live external YouTube playlist had restricted scraping:
  // still create a structured Mettleway. course roadmap seeded with its real metadata
  return buildDynamicTrackerFromInput({
    inputUrl: playlistUrl,
    rawTopic: playlist.title,
    extractedData: {
      title: playlist.title,
      instructor: playlist.channelTitle,
      category: playlist.category,
    },
    dailyMinutes,
    scheduledTime,
    studyDays,
    trackerId,
  });
}

const SORT_OPTIONS: Array<{ value: YouTubeSearchOrder; label: string }> = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'viewCount', label: 'Most Viewed' },
];

const MIN_LENGTH_OPTIONS: Array<{ value: MinPlaylistLengthFilter; label: string }> = [
  { value: 0, label: 'All Playlists' },
  { value: 5, label: '5+ Lectures' },
  { value: 15, label: '15+ Lectures' },
];

interface YouTubeCourseSearchResultsProps {
  results: YouTubePlaylistSearchItem[];
  isLoading: boolean;
  isLoadingMore?: boolean;
  enrollingPlaylistId: string | null;
  query: string;
  source?: 'youtube_api' | 'curated_fallback';
  notice?: string;
  totalResults?: number;
  nextPageToken?: string | null;
  onLoadMore?: () => void;
  sortOrder?: YouTubeSearchOrder;
  onSortOrderChange?: (order: YouTubeSearchOrder) => void;
  minLectures?: MinPlaylistLengthFilter;
  onMinLecturesChange?: (minLectures: MinPlaylistLengthFilter) => void;
  onEnrollPlaylist: (playlist: YouTubePlaylistSearchItem) => void;
  columns?: 2 | 3;
}

export const YouTubeCourseSearchResults: React.FC<
  YouTubeCourseSearchResultsProps
> = ({
  results,
  isLoading,
  isLoadingMore = false,
  enrollingPlaylistId,
  query,
  source = 'curated_fallback',
  notice,
  totalResults,
  nextPageToken = null,
  onLoadMore,
  sortOrder = 'relevance',
  onSortOrderChange,
  minLectures = 0,
  onMinLecturesChange,
  onEnrollPlaylist,
  columns = 2,
}) => {
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});

  const gridColsClass =
    columns === 3
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2';

  const filteredResults = useMemo(
    () => filterPlaylistsByMinLength(results, minLectures),
    [results, minLectures]
  );

  const resolvedTotalResults =
    typeof totalResults === 'number' &&
    Number.isFinite(totalResults) &&
    totalResults >= results.length
      ? Math.floor(totalResults)
      : results.length;

  const hasControls = Boolean(onSortOrderChange || onMinLecturesChange);

  const renderFilterControls = () => {
    if (!hasControls) return null;

    return (
      <div
        data-testid="course-search-controls"
        className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800"
      >
        {onSortOrderChange && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 whitespace-nowrap shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
              <span>Sort</span>
            </span>
            <div
              role="group"
              aria-label="Sort playlists"
              className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
            >
              {SORT_OPTIONS.map(opt => {
                const isActive = sortOrder === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`sort-order-${opt.value}`}
                    aria-pressed={isActive}
                    disabled={isLoading}
                    onClick={() => {
                      if (opt.value !== sortOrder) {
                        onSortOrderChange(opt.value);
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-60 ${
                      isActive
                        ? 'bg-amber-500 text-zinc-950 shadow-xs'
                        : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {onMinLecturesChange && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 whitespace-nowrap shrink-0">
              <ListFilter className="w-3.5 h-3.5 text-amber-400" />
              <span>Min Length</span>
            </span>
            <div
              role="group"
              aria-label="Minimum playlist length"
              className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
            >
              {MIN_LENGTH_OPTIONS.map(opt => {
                const isActive = minLectures === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`min-length-${opt.value}`}
                    aria-pressed={isActive}
                    onClick={() => onMinLecturesChange(opt.value)}
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      isActive
                        ? 'bg-amber-500 text-zinc-950 shadow-xs'
                        : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-3.5">
        {renderFilterControls()}
        <div
          data-testid="course-search-loading"
          className={`grid ${gridColsClass} gap-3.5`}
        >
          {[1, 2, 3, 4, 5, 6].slice(0, columns === 3 ? 6 : 4).map(n => (
            <div
              key={n}
              className="rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-zinc-800" />
              <div className="p-3.5 space-y-2.5">
                <div className="h-3.5 bg-zinc-800 rounded w-5/6" />
                <div className="h-3 bg-zinc-800 rounded w-1/2" />
                <div className="h-8 bg-zinc-800 rounded-lg w-full mt-2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="space-y-3.5">
        {renderFilterControls()}
        <div
          data-testid="course-search-empty"
          className="rounded-xl bg-zinc-900 border border-zinc-800 p-8 text-center space-y-2"
        >
          <Search className="w-7 h-7 text-amber-400 mx-auto opacity-80" />
          <p className="text-sm font-bold text-zinc-100">
            No playlists found for &ldquo;{query}&rdquo;
          </p>
          <p className="text-xs text-zinc-400">
            Try searching a broader topic like &ldquo;Python Full Course&rdquo;, &ldquo;React JS&rdquo;, or &ldquo;DSA&rdquo;.
          </p>
        </div>
      </div>
    );
  }

  const formattedTotal = formatTotalResultsCount(resolvedTotalResults);

  return (
    <div className="space-y-3.5" data-testid="course-search-results-grid">
      {/* Sort & Minimum Playlist Length Controls */}
      {renderFilterControls()}

      {/* Live Total Count & Source Results Header */}
      <div
        data-testid="course-search-total-header"
        className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400 px-0.5"
      >
        <div className="font-semibold text-zinc-200 tabular-nums">
          {minLectures > 0 ? (
            <span>
              Showing <span className="text-amber-400 font-bold">{filteredResults.length}</span>{' '}
              matching ({minLectures}+ Lectures)
              <span className="text-zinc-500 mx-1.5" aria-hidden="true">
                ·
              </span>
              <span className="text-zinc-400 font-normal">
                {results.length} loaded of {formattedTotal} total
                {query ? ` for "${query}"` : ''}
              </span>
            </span>
          ) : query ? (
            <span>
              Showing <span className="text-amber-400 font-bold">{results.length}</span> of{' '}
              <span className="text-zinc-100 font-bold">{formattedTotal}</span> YouTube courses for{' '}
              &ldquo;{query}&rdquo;
            </span>
          ) : (
            <span>
              Showing <span className="text-amber-400 font-bold">{results.length}</span> of{' '}
              <span className="text-zinc-100 font-bold">{formattedTotal}</span> Recommended YouTube
              Courses
            </span>
          )}
        </div>
        <div className="text-[11px] text-zinc-400 flex items-center gap-2">
          <span>
            {source === 'youtube_api'
              ? 'Live YouTube Data API v3'
              : notice || 'Mettleway. Curated Catalog'}
          </span>
        </div>
      </div>

      {/* Empty state when minimum playlist length hides all currently loaded playlists */}
      {filteredResults.length === 0 ? (
        <div
          data-testid="course-search-filtered-empty"
          className="rounded-xl bg-zinc-900 border border-zinc-800 p-7 text-center space-y-3"
        >
          <p className="text-sm font-bold text-zinc-100">
            No loaded playlists match {minLectures}+ Lectures yet
          </p>
          <p className="text-xs text-zinc-400">
            {nextPageToken
              ? 'Load the next page of playlists below or switch back to All Playlists.'
              : 'Try lowering the minimum playlist length filter to see all discovered courses.'}
          </p>
          {onMinLecturesChange && (
            <button
              type="button"
              onClick={() => onMinLecturesChange(0)}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-400 font-bold text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Show All Playlists
            </button>
          )}
        </div>
      ) : (
        /* Obsidian Dark Playlist Cards */
        <div className={`grid ${gridColsClass} gap-3.5`}>
          {filteredResults.map(playlist => {
            const isEnrolling = enrollingPlaylistId === playlist.playlistId;
            const isAnyEnrolling = Boolean(enrollingPlaylistId);
            const lectureCount = getPlaylistLectureCount(playlist);
            const lectureLabel = lectureCount > 0 ? `${lectureCount} Lectures` : 'Playlist';
            const thumbFailed = Boolean(failedThumbIds[playlist.playlistId]);

            return (
              <div
                key={playlist.playlistId}
                data-testid="course-search-result-card"
                className="group rounded-xl bg-zinc-900 border border-zinc-800 hover:border-amber-500/50 overflow-hidden flex flex-col transition-colors shadow-md"
              >
                {/* 16:9 Playlist Thumbnail */}
                <div className="relative aspect-video bg-zinc-950 overflow-hidden border-b border-zinc-800">
                  {thumbFailed ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 px-4 text-center">
                      <Youtube className="w-7 h-7 text-amber-400/80" />
                      <span className="text-[11px] font-semibold text-zinc-400 line-clamp-2">
                        {playlist.title}
                      </span>
                    </div>
                  ) : (
                    <img
                      src={playlist.thumbnail}
                      alt={playlist.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedThumbIds(prev => ({
                          ...prev,
                          [playlist.playlistId]: true,
                        }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-zinc-950/85 via-zinc-950/35 to-transparent pointer-events-none" />
                  <div
                    data-testid="course-card-lectures"
                    className="absolute bottom-2 right-2 bg-zinc-950/90 border border-zinc-700/80 text-zinc-100 text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-md flex items-center gap-1"
                  >
                    <Youtube className="w-3 h-3 text-amber-400 shrink-0" />
                    <span>{lectureLabel}</span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <h4 className="text-xs sm:text-sm font-bold text-zinc-100 line-clamp-2 leading-snug">
                      {playlist.title}
                    </h4>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
                      <BookOpen className="w-3 h-3 text-amber-400 shrink-0" />
                      <span
                        data-testid="course-card-channel"
                        className="truncate font-medium text-zinc-300"
                      >
                        {playlist.channelTitle}
                      </span>
                      {lectureCount > 0 && (
                        <>
                          <span className="text-zinc-600 shrink-0" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-zinc-400 font-mono tabular-nums whitespace-nowrap shrink-0">
                            {lectureLabel}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Forge Amber Primary Action */}
                  <button
                    type="button"
                    data-testid="enroll-playlist-btn"
                    disabled={isAnyEnrolling}
                    onClick={() => onEnrollPlaylist(playlist)}
                    className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-zinc-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs whitespace-nowrap"
                  >
                    {isEnrolling ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Importing Playlist...</span>
                      </>
                    ) : (
                      <>
                        <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                        <span>Enroll &amp; Set Schedule</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Footer: Load More Courses */}
      {nextPageToken && onLoadMore && (
        <div
          data-testid="course-search-pagination-footer"
          className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-zinc-800/80"
        >
          <span className="text-[11px] text-zinc-400 tabular-nums">
            Loaded <span className="text-zinc-200 font-semibold">{results.length}</span> of{' '}
            <span className="text-zinc-200 font-semibold">{formattedTotal}</span> matching playlists
          </span>
          <button
            type="button"
            data-testid="load-more-courses-btn"
            disabled={isLoadingMore || Boolean(enrollingPlaylistId)}
            onClick={onLoadMore}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/60 hover:border-amber-400 text-amber-400 font-extrabold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Loading More Courses...</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4 shrink-0" />
                <span>Load More Courses</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
