import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { CloudUpload, Film, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { CapturedMediaPayload, CreateCameraModal } from './components/CreateCameraModal';
import { FloatingMiniPlayer } from './components/FloatingMiniPlayer';
import { ShortsShelf, ShortsShelfSkeleton } from './components/ShortsShelf';
import { ShortsView } from './components/ShortsView';
import { SidebarNav } from './components/SidebarNav';
import { SubscriptionsView } from './components/SubscriptionsView';
import { TopNav } from './components/TopNav';
import { YouView } from './components/YouView';
import {
  hasUploadDraft,
  loadUploadDraft,
  UploadDraft,
  UploadModal,
} from './components/UploadModal';
import { VideoCard } from './components/VideoCard';
import { WatchView } from './components/WatchView';
import { auth, googleProvider } from './lib/firebase';
import { listenForegroundPush } from './lib/messaging';
import {
  rankLongVideoRecommendations,
  rankShortsRecommendations,
} from './lib/recommendations';
import {
  applyReactionChange,
  loadCachedReactions,
  loadSelectedInterests,
  loadWatchTelemetry,
  recordWatchProgressTelemetry,
  saveCachedReactions,
  saveSelectedInterests,
} from './lib/watchTelemetry';
import {
  ensureUserAndChannel,
  fetchMySubscriptions,
  fetchOrInitNotificationPreferences,
  fetchUserReactionsForVideos,
  fetchVideoById,
  fetchWatchHistory,
  recordVideoView,
  subscribeMySubscriptions,
  subscribeNotifications,
  subscribePublicVideos,
  syncSubscriberInterests,
  toggleSubscription,
  toggleVideoReaction,
  updateCreatorNotificationPreference,
} from './services/hartlineService';
import {
  AppNotification,
  AppRoute,
  Channel,
  CreatorNotificationPreference,
  FilterCategory,
  isShortVideo,
  ReactionType,
  RecommendationSignals,
  SubscriptionItem,
  UserPrivate,
  UserVideoRef,
  VIDEO_CATEGORIES,
  VideoCategory,
  VideoItem,
  WatchEngagementRecord,
} from './types/hartline';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [myChannel, setMyChannel] = useState<Channel | null>(null);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('hartline_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [route, setRoute] = useState<AppRoute>('home');
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [selectedShortId, setSelectedShortId] = useState<string | null>(null);
  const [miniPlayerState, setMiniPlayerState] = useState<{
    video: VideoItem;
    currentTimeSec: number;
    isPlaying: boolean;
  } | null>(null);
  const [watchResumeTime, setWatchResumeTime] = useState<number>(0);
  const [watchAutoPlay, setWatchAutoPlay] = useState<boolean>(true);
  const activeWatchPlaybackRef = useRef<{ currentTimeSec: number; isPlaying: boolean }>({
    currentTimeSec: 0,
    isPlaying: true,
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [createFlowStep, setCreateFlowStep] = useState<'closed' | 'camera' | 'editor'>('closed');
  const [capturedMedia, setCapturedMedia] = useState<CapturedMediaPayload | null>(null);
  const [editorInitialMode, setEditorInitialMode] = useState<'file' | 'url'>('file');
  const [resumeDraftData, setResumeDraftData] = useState<UploadDraft | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('All');
  const [showInterestsBar, setShowInterestsBar] = useState(false);

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [liveLimit, setLiveLimit] = useState(24);
  const [hasMoreVideos, setHasMoreVideos] = useState(false);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [watchHistory, setWatchHistory] = useState<UserVideoRef[]>([]);
  const [selectedInterests, setSelectedInterests] = useState<VideoCategory[]>(() =>
    loadSelectedInterests(null)
  );
  const [watchTelemetry, setWatchTelemetry] = useState<Record<string, WatchEngagementRecord>>(() =>
    loadWatchTelemetry(null)
  );
  const [reactionState, setReactionState] = useState<{
    liked: Set<string>;
    disliked: Set<string>;
  }>(() => {
    const cached = loadCachedReactions(null);
    return {
      liked: new Set(cached.liked),
      disliked: new Set(cached.disliked),
    };
  });
  const likedVideoIds = reactionState.liked;
  const dislikedVideoIds = reactionState.disliked;
  const reactionStateRef = useRef(reactionState);
  reactionStateRef.current = reactionState;
  const busyReactionIdsRef = useRef<Set<string>>(new Set());
  const fetchedReactionIdsRef = useRef<Set<string>>(new Set());

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifLimit, setNotifLimit] = useState(20);
  const [hasMoreNotifs, setHasMoreNotifs] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [defaultCreatorPref, setDefaultCreatorPref] =
    useState<CreatorNotificationPreference>('personalized');

  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('hartline_theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      fetchedReactionIdsRef.current.clear();

      const uid = nextUser?.uid || null;
      setSelectedInterests(loadSelectedInterests(uid));
      setWatchTelemetry(loadWatchTelemetry(uid));
      const cached = loadCachedReactions(uid);
      setReactionState({
        liked: new Set(cached.liked),
        disliked: new Set(cached.disliked),
      });

      if (nextUser) {
        try {
          const [{ userPrivate: uPriv, channel }, subs, history, notifPrefs] = await Promise.all([
            ensureUserAndChannel(nextUser),
            fetchMySubscriptions(nextUser.uid),
            fetchWatchHistory(nextUser.uid),
            fetchOrInitNotificationPreferences(nextUser.uid),
          ]);
          setUserPrivate(uPriv);
          setMyChannel(channel);
          setSubscriptions(subs);
          setWatchHistory(history);
          setDefaultCreatorPref(notifPrefs.defaultCreatorPreference);
        } catch (err) {
          console.error(err);
        }
      } else {
        setUserPrivate(null);
        setMyChannel(null);
        setSubscriptions([]);
        setWatchHistory([]);
        setNotifications([]);
        setHasMoreNotifs(false);
      }
    });
    return unsubscribe;
  }, []);

  // Real-time Firestore listener for user's subscriptions
  useEffect(() => {
    if (!user) {
      setSubscriptions([]);
      return;
    }
    const unsubscribe = subscribeMySubscriptions(
      user.uid,
      (items) => {
        setSubscriptions(items);
      },
      (err) => {
        console.error(err);
      }
    );
    return unsubscribe;
  }, [user?.uid]);

  // Real-time Firestore listener for user's notifications with pagination
  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setLoadingNotifs(false);
      setHasMoreNotifs(false);
      return;
    }
    setLoadingNotifs(true);
    const unsubscribe = subscribeNotifications(
      user.uid,
      notifLimit,
      ({ items, hasMore }) => {
        setNotifications(items);
        setHasMoreNotifs(hasMore);
        setLoadingNotifs(false);
      },
      (err) => {
        console.error(err);
        setLoadingNotifs(false);
      }
    );
    return unsubscribe;
  }, [user?.uid, notifLimit]);

  // Foreground FCM push message listener
  useEffect(() => {
    if (!user) return;
    let cleanup = () => {};
    void listenForegroundPush((payload) => {
      const title = payload.notification?.title || payload.data?.title;
      const body = payload.notification?.body || payload.data?.body;
      if (title) {
        showNotice(body ? `${title}: ${body}` : title);
      }
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup();
  }, [user?.uid, showNotice]);

  // Real-time Firestore listener for public videos with expandable pagination window
  useEffect(() => {
    const unsubscribe = subscribePublicVideos(
      liveLimit,
      ({ items, hasMore }) => {
        setVideos(items);
        setHasMoreVideos(hasMore);
        setLoadingFeed(false);
        setLoadingMore(false);
      },
      (err) => {
        console.error(err);
        setLoadingFeed(false);
        setLoadingMore(false);
      }
    );
    return unsubscribe;
  }, [liveLimit]);

  // Hydrate real Firestore liked/disliked reactions for loaded videos when signed in
  useEffect(() => {
    if (!user || videos.length === 0) return;
    const uncheckedIds = videos
      .map((v) => v.id)
      .filter((id) => !fetchedReactionIdsRef.current.has(id))
      .slice(0, 15);
    if (uncheckedIds.length === 0) return;

    uncheckedIds.forEach((id) => fetchedReactionIdsRef.current.add(id));
    let active = true;
    fetchUserReactionsForVideos(uncheckedIds, user.uid)
      .then(({ likedIds, dislikedIds }) => {
        if (!active) return;
        setReactionState((prev) => {
          const nextLiked = new Set(prev.liked);
          const nextDisliked = new Set(prev.disliked);
          likedIds.forEach((id) => {
            nextLiked.add(id);
            nextDisliked.delete(id);
          });
          dislikedIds.forEach((id) => {
            nextDisliked.add(id);
            nextLiked.delete(id);
          });
          saveCachedReactions(user.uid, nextLiked, nextDisliked);
          return { liked: nextLiked, disliked: nextDisliked };
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [user, videos]);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#watch=')) {
      const id = decodeURIComponent(hash.slice('#watch='.length));
      if (id) {
        setSelectedVideoId(id);
        setRoute('watch');
      }
    } else if (hash.startsWith('#shorts=')) {
      const id = decodeURIComponent(hash.slice('#shorts='.length));
      if (id) {
        setSelectedShortId(id);
        setRoute('shorts');
      }
    }
  }, []);

  const longVideos = useMemo(() => videos.filter((v) => !isShortVideo(v)), [videos]);
  const shortVideos = useMemo(() => videos.filter((v) => isShortVideo(v)), [videos]);

  const subscribedChannelIds = useMemo(
    () => new Set(subscriptions.map((s) => s.channelId)),
    [subscriptions]
  );

  const subscriptionPreferences = useMemo(() => {
    const map: Record<string, CreatorNotificationPreference> = {};
    for (const sub of subscriptions) {
      map[sub.channelId] = sub.notificationPreference || 'personalized';
    }
    return map;
  }, [subscriptions]);

  const recommendationSignals: RecommendationSignals = useMemo(
    () => ({
      uid: user?.uid || null,
      watchHistory,
      likedVideoIds,
      dislikedVideoIds,
      subscribedChannelIds,
      selectedInterests,
      activeCategory,
      searchQuery,
      watchTelemetry,
    }),
    [
      user?.uid,
      watchHistory,
      likedVideoIds,
      dislikedVideoIds,
      subscribedChannelIds,
      selectedInterests,
      activeCategory,
      searchQuery,
      watchTelemetry,
    ]
  );

  // Separate recommendation ranking pipelines for Long-form vs Shorts
  const rankedLongVideos = useMemo(
    () => rankLongVideoRecommendations(longVideos, videos, recommendationSignals),
    [longVideos, videos, recommendationSignals]
  );

  const rankedHomeShorts = useMemo(
    () => rankShortsRecommendations(shortVideos, videos, recommendationSignals),
    [shortVideos, videos, recommendationSignals]
  );

  const rankedAllShorts = useMemo(
    () =>
      rankShortsRecommendations(shortVideos, videos, {
        ...recommendationSignals,
        activeCategory: 'All',
        searchQuery: '',
      }),
    [shortVideos, videos, recommendationSignals]
  );

  const activeWatchVideo = useMemo(() => {
    if (!selectedVideoId) return null;
    return videos.find((v) => v.id === selectedVideoId) || null;
  }, [videos, selectedVideoId]);

  const upNextVideos = useMemo(() => {
    if (!activeWatchVideo) return [];
    return rankedLongVideos.filter((v) => v.id !== activeWatchVideo.id).slice(0, 12);
  }, [rankedLongVideos, activeWatchVideo]);

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      if (!message.includes('popup-closed-by-user')) {
        showNotice(message);
      }
    }
  }, [showNotice]);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  const handleNavigate = useCallback(
    (nextRoute: AppRoute) => {
      if (route === 'watch' && activeWatchVideo && nextRoute !== 'watch') {
        setMiniPlayerState({
          video: activeWatchVideo,
          currentTimeSec: activeWatchPlaybackRef.current.currentTimeSec,
          isPlaying: activeWatchPlaybackRef.current.isPlaying,
        });
      }

      if (nextRoute !== 'watch' && nextRoute !== 'shorts') {
        window.location.hash = '';
      } else if (nextRoute === 'shorts') {
        setSelectedShortId(null);
        window.location.hash = '';
      }
      setRoute(nextRoute);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [route, activeWatchVideo]
  );

  const handleMinimizeWatchPlayer = useCallback(
    (currentTimeSec: number, isPlaying: boolean) => {
      if (!activeWatchVideo) return;
      setMiniPlayerState({
        video: activeWatchVideo,
        currentTimeSec,
        isPlaying,
      });
      setRoute('home');
      window.location.hash = '';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeWatchVideo]
  );

  const handleWatchPlaybackStateChange = useCallback(
    (currentTimeSec: number, isPlaying: boolean) => {
      activeWatchPlaybackRef.current = { currentTimeSec, isPlaying };
    },
    []
  );

  const handleExpandMiniPlayer = useCallback(
    (currentTimeSec: number, isPlaying: boolean) => {
      if (!miniPlayerState) return;
      const targetVideo = miniPlayerState.video;
      setSelectedVideoId(targetVideo.id);
      setWatchResumeTime(currentTimeSec);
      setWatchAutoPlay(isPlaying);
      activeWatchPlaybackRef.current = { currentTimeSec, isPlaying };
      setMiniPlayerState(null);
      setRoute('watch');
      window.location.hash = `watch=${encodeURIComponent(targetVideo.id)}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [miniPlayerState]
  );

  const handleCloseMiniPlayer = useCallback(() => {
    setMiniPlayerState(null);
  }, []);

  const handleSelectVideo = useCallback(
    (video: VideoItem) => {
      if (isShortVideo(video)) {
        setSelectedShortId(video.id);
        setRoute('shorts');
        window.location.hash = `shorts=${encodeURIComponent(video.id)}`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (miniPlayerState && miniPlayerState.video.id === video.id) {
        setWatchResumeTime(miniPlayerState.currentTimeSec);
        setWatchAutoPlay(miniPlayerState.isPlaying);
        activeWatchPlaybackRef.current = {
          currentTimeSec: miniPlayerState.currentTimeSec,
          isPlaying: miniPlayerState.isPlaying,
        };
        setMiniPlayerState(null);
      } else {
        setWatchResumeTime(0);
        setWatchAutoPlay(true);
        activeWatchPlaybackRef.current = { currentTimeSec: 0, isPlaying: true };
        setMiniPlayerState(null);
      }
      setSelectedVideoId(video.id);
      setRoute('watch');
      window.location.hash = `watch=${encodeURIComponent(video.id)}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [miniPlayerState]
  );

  const handleOpenUpload = useCallback(async () => {
    let activeUser = user || auth.currentUser;
    if (!activeUser) {
      await handleSignIn();
      activeUser = auth.currentUser;
      if (!activeUser) return;
    }
    if (!myChannel || !userPrivate) {
      try {
        const { userPrivate: uPriv, channel } = await ensureUserAndChannel(activeUser);
        setUserPrivate(uPriv);
        setMyChannel(channel);
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Unable to load creator channel.');
        return;
      }
    }
    setCapturedMedia(null);
    setResumeDraftData(null);
    setEditorInitialMode('file');
    setCreateFlowStep('camera');
  }, [user, myChannel, userPrivate, handleSignIn, showNotice]);

  const handleToggleSubscribe = useCallback(
    async (targetChannel: {
      id: string;
      displayName: string;
      handle: string;
      avatarUrl?: string;
    }) => {
      let activeUser = user || auth.currentUser;
      if (!activeUser) {
        await handleSignIn();
        activeUser = auth.currentUser;
        if (!activeUser) return;
      }
      if (activeUser.uid === targetChannel.id) {
        showNotice("You can't subscribe to your own channel.");
        return;
      }

      try {
        await ensureUserAndChannel(activeUser);
        const res = await toggleSubscription(activeUser.uid, targetChannel, {
          subscriberName: myChannel?.displayName || activeUser.displayName || 'A viewer',
          subscriberAvatar: myChannel?.avatarUrl || activeUser.photoURL || '',
          subscriberInterests: selectedInterests,
          defaultPreference: defaultCreatorPref,
        });
        if (res.subscribed) {
          setSubscriptions((prev) => [
            {
              id: `${activeUser!.uid}_${targetChannel.id}`,
              subscriberId: activeUser!.uid,
              channelId: targetChannel.id,
              channelName: targetChannel.displayName,
              channelHandle: targetChannel.handle,
              channelAvatar: targetChannel.avatarUrl,
              notificationPreference: res.notificationPreference,
              subscriberInterests: selectedInterests,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            ...prev.filter((s) => s.channelId !== targetChannel.id),
          ]);
          showNotice(`Subscribed to ${targetChannel.displayName}.`);
        } else {
          setSubscriptions((prev) => prev.filter((s) => s.channelId !== targetChannel.id));
          showNotice(`Unsubscribed from ${targetChannel.displayName}.`);
        }
      } catch (err) {
        showNotice(
          err instanceof Error
            ? err.message
            : 'Unable to update subscription. Please try again.'
        );
      }
    },
    [user, myChannel, selectedInterests, defaultCreatorPref, handleSignIn, showNotice]
  );

  const handleChangeSubscriptionPreference = useCallback(
    async (
      targetChannel: {
        id: string;
        displayName: string;
        handle: string;
        avatarUrl?: string;
      },
      preference: CreatorNotificationPreference
    ) => {
      let activeUser = user || auth.currentUser;
      if (!activeUser) {
        await handleSignIn();
        activeUser = auth.currentUser;
        if (!activeUser) return;
      }

      try {
        await updateCreatorNotificationPreference(
          activeUser.uid,
          targetChannel,
          preference,
          selectedInterests
        );
        setSubscriptions((prev) => {
          const exists = prev.some((s) => s.channelId === targetChannel.id);
          if (!exists) {
            return [
              {
                id: `${activeUser!.uid}_${targetChannel.id}`,
                subscriberId: activeUser!.uid,
                channelId: targetChannel.id,
                channelName: targetChannel.displayName,
                channelHandle: targetChannel.handle,
                channelAvatar: targetChannel.avatarUrl,
                notificationPreference: preference,
                subscriberInterests: selectedInterests,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
              ...prev,
            ];
          }
          return prev.map((s) =>
            s.channelId === targetChannel.id
              ? { ...s, notificationPreference: preference, updatedAt: new Date() }
              : s
          );
        });
        const label =
          preference === 'all'
            ? 'All notifications enabled'
            : preference === 'personalized'
            ? 'Personalized notifications selected'
            : 'Notifications muted for this creator';
        showNotice(`${targetChannel.displayName}: ${label}.`);
      } catch (err) {
        showNotice(
          err instanceof Error
            ? err.message
            : 'Unable to save notification preference.'
        );
      }
    },
    [user, selectedInterests, handleSignIn, showNotice]
  );

  const handleSelectVideoById = useCallback(
    (videoId: string) => {
      const target = videos.find((v) => v.id === videoId);
      if (target) {
        handleSelectVideo(target);
        return;
      }
      setSelectedVideoId(videoId);
      setRoute('watch');
      window.location.hash = `watch=${encodeURIComponent(videoId)}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void fetchVideoById(videoId)
        .then((fetched) => {
          if (!fetched) return;
          setVideos((prev) =>
            prev.some((v) => v.id === fetched.id) ? prev : [fetched, ...prev]
          );
          handleSelectVideo(fetched);
        })
        .catch(() => {});
    },
    [videos, handleSelectVideo]
  );

  const handleVideoUpdated = useCallback((updated: VideoItem) => {
    setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
  }, []);

  const handleVideoDeleted = useCallback((videoId: string) => {
    setVideos((prev) => prev.filter((v) => v.id !== videoId));
    setSelectedVideoId((curr) => (curr === videoId ? null : curr));
    setSelectedShortId((curr) => (curr === videoId ? null : curr));
    setMiniPlayerState((curr) => (curr?.video.id === videoId ? null : curr));
    if (route === 'watch') {
      setRoute('home');
      window.location.hash = '';
    }
    showNotice('Video deleted.');
  }, [route, showNotice]);

  const handleRecordView = useCallback(
    (video: VideoItem) => {
      if (!user) return;
      setWatchHistory((prev) => [
        {
          videoId: video.id,
          title: video.title,
          thumbnailUrl: video.thumbnailUrl,
          channelId: video.channelId,
          channelName: video.channelName,
          durationSec: video.durationSec,
          recordedAt: new Date(),
        },
        ...prev.filter((h) => h.videoId !== video.id),
      ]);
      void recordVideoView(video, user).then(() => {
        setVideos((prev) =>
          prev.map((v) => (v.id === video.id ? { ...v, viewsCount: v.viewsCount + 1 } : v))
        );
      });
    },
    [user]
  );

  const handleWatchProgress = useCallback(
    (video: VideoItem, watchedSec: number, durationSec: number) => {
      const uid = user?.uid || null;
      setWatchTelemetry((prev) =>
        recordWatchProgressTelemetry(uid, prev, video, watchedSec, durationSec)
      );
    },
    [user?.uid]
  );

  const handleReactionChanged = useCallback(
    (videoId: string, nextReaction: ReactionType | null) => {
      const uid = user?.uid || null;
      setReactionState((prev) => {
        const { likedSet, dislikedSet } = applyReactionChange(
          prev.liked,
          prev.disliked,
          videoId,
          nextReaction
        );
        saveCachedReactions(uid, likedSet, dislikedSet);
        return { liked: likedSet, disliked: dislikedSet };
      });
    },
    [user?.uid]
  );

  const handleReactToVideo = useCallback(
    async (video: VideoItem, type: ReactionType) => {
      let activeUser = user || auth.currentUser;
      if (!activeUser) {
        await handleSignIn();
        activeUser = auth.currentUser;
        if (!activeUser) return;
      }
      if (busyReactionIdsRef.current.has(video.id)) return;

      const currentState = reactionStateRef.current;
      const prevReaction: ReactionType | null = currentState.liked.has(video.id)
        ? 'like'
        : currentState.disliked.has(video.id)
        ? 'dislike'
        : null;

      let nextReaction: ReactionType | null = type;
      let likesDelta = 0;
      let dislikesDelta = 0;

      if (prevReaction === type) {
        nextReaction = null;
        if (type === 'like' && video.likesCount > 0) likesDelta = -1;
        if (type === 'dislike' && video.dislikesCount > 0) dislikesDelta = -1;
      } else if (prevReaction === 'like' && type === 'dislike') {
        likesDelta = video.likesCount > 0 ? -1 : 0;
        dislikesDelta = 1;
      } else if (prevReaction === 'dislike' && type === 'like') {
        likesDelta = 1;
        dislikesDelta = video.dislikesCount > 0 ? -1 : 0;
      } else {
        likesDelta = type === 'like' ? 1 : 0;
        dislikesDelta = type === 'dislike' ? 1 : 0;
      }

      busyReactionIdsRef.current.add(video.id);
      handleReactionChanged(video.id, nextReaction);
      handleVideoUpdated({
        ...video,
        likesCount: Math.max(0, video.likesCount + likesDelta),
        dislikesCount: Math.max(0, video.dislikesCount + dislikesDelta),
      });

      try {
        const res = await toggleVideoReaction(video, activeUser, type);
        handleReactionChanged(video.id, res.reaction);
        handleVideoUpdated({
          ...video,
          likesCount: Math.max(0, video.likesCount + res.likesDelta),
          dislikesCount: Math.max(0, video.dislikesCount + res.dislikesDelta),
        });
      } catch (err) {
        handleReactionChanged(video.id, prevReaction);
        handleVideoUpdated(video);
        showNotice(
          err instanceof Error ? err.message : 'Unable to update reaction. Please try again.'
        );
      } finally {
        busyReactionIdsRef.current.delete(video.id);
      }
    },
    [user, handleSignIn, handleReactionChanged, handleVideoUpdated, showNotice]
  );

  const handleToggleInterest = useCallback(
    (interest: VideoCategory) => {
      const uid = user?.uid || null;
      setSelectedInterests((prev) => {
        const next = prev.includes(interest)
          ? prev.filter((item) => item !== interest)
          : [...prev, interest];
        saveSelectedInterests(uid, next);
        if (uid && subscriptions.length > 0) {
          void syncSubscriberInterests(uid, subscriptions, next);
        }
        return next;
      });
    },
    [user?.uid, subscriptions]
  );

  const handleLoadMore = useCallback(() => {
    if (loadingMore || !hasMoreVideos) return;
    setLoadingMore(true);
    setLiveLimit((prev) => prev + 24);
  }, [loadingMore, hasMoreVideos]);

  const handleSearchChange = useCallback(
    (q: string) => {
      setSearchQuery(q);
      if (q.trim() && route !== 'home') {
        setRoute('home');
        window.location.hash = '';
      }
    },
    [route]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#0B0C0F]">
        <div className="flex items-center gap-3 text-neutral-700 dark:text-neutral-300">
          <span className="w-7 h-5 rounded-md bg-rose-600 flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-white" aria-hidden="true">
              <path d="M8 5.5v13l10-6.5-10-6.5z" />
            </svg>
          </span>
          <span className="font-display text-lg font-bold tracking-tight">HARTLINE</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#0B0C0F] text-neutral-900 dark:text-neutral-100">
      <TopNav
        user={user}
        channel={myChannel}
        searchQuery={searchQuery}
        theme={theme}
        notifications={notifications}
        loadingNotifications={loadingNotifs}
        hasMoreNotifications={hasMoreNotifs}
        onLoadMoreNotifications={() => setNotifLimit((prev) => prev + 20)}
        onSelectVideoById={handleSelectVideoById}
        onShowNotice={showNotice}
        onSearchChange={handleSearchChange}
        onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        onNavigateHome={() => {
          setSearchQuery('');
          setActiveCategory('All');
          handleNavigate('home');
        }}
        onOpenUpload={handleOpenUpload}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      {notice && (
        <div className="fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 max-w-sm rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-4 py-3 text-xs font-semibold shadow-xl">
          {notice}
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {route !== 'watch' && (
          <SidebarNav
            activeRoute={route}
            collapsed={sidebarCollapsed}
            onNavigate={handleNavigate}
            onOpenUpload={handleOpenUpload}
          />
        )}

        <main className={`flex-1 min-w-0 ${route === 'shorts' ? 'pb-14 lg:pb-0' : 'pb-20 lg:pb-8'}`}>
          {route === 'home' && (
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5 sm:space-y-6">
              {/* Category Filter & Personal Interests Strip */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
                  <button
                    type="button"
                    onClick={() => setShowInterestsBar((prev) => !prev)}
                    className={`h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors border ${
                      showInterestsBar || selectedInterests.length > 0
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        : 'border-neutral-200 dark:border-white/[0.08] bg-neutral-100 dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>
                      Interests{selectedInterests.length > 0 ? ` (${selectedInterests.length})` : ''}
                    </span>
                  </button>

                  {VIDEO_CATEGORIES.map((category) => {
                    const active = activeCategory === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setActiveCategory(category)}
                        className={`h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
                            : 'bg-neutral-100 dark:bg-white/[0.08] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.14]'
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>

                {showInterestsBar && (
                  <div className="rounded-xl bg-neutral-50 dark:bg-[#13151B] border border-neutral-200 dark:border-white/[0.08] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                        Select topics to personalize your Shorts and Home recommendations
                      </p>
                      {selectedInterests.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedInterests([]);
                            saveSelectedInterests(user?.uid || null, []);
                          }}
                          className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {VIDEO_CATEGORIES.filter((c): c is VideoCategory => c !== 'All').map(
                        (topic) => {
                          const picked = selectedInterests.includes(topic);
                          return (
                            <button
                              key={topic}
                              type="button"
                              onClick={() => handleToggleInterest(topic)}
                              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                                picked
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.1] text-neutral-700 dark:text-neutral-300 hover:border-rose-500/50'
                              }`}
                            >
                              {topic}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Real Firestore Mixed Feed: Long-form Videos + Interleaved Personalized Shorts Shelves */}
              {loadingFeed ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="space-y-3 animate-pulse">
                        <div className="aspect-video -mx-4 sm:mx-0 sm:rounded-xl bg-neutral-200 dark:bg-white/[0.06]" />
                        <div className="flex gap-3">
                          <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.06] shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-4/5 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                            <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <ShortsShelfSkeleton />
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                    {[5, 6, 7, 8].map((i) => (
                      <div key={i} className="space-y-3 animate-pulse">
                        <div className="aspect-video -mx-4 sm:mx-0 sm:rounded-xl bg-neutral-200 dark:bg-white/[0.06]" />
                        <div className="flex gap-3">
                          <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.06] shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-4/5 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                            <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : videos.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] py-16 sm:py-24 px-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center mx-auto">
                    <Film className="w-7 h-7 text-rose-500" />
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h1 className="font-display text-xl font-bold text-neutral-900 dark:text-white">
                      No videos uploaded yet
                    </h1>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      HARTLINE streams real creator uploads stored on Cloudinary and indexed in Firebase Firestore. Videos 2+ min appear here; under 2 min appear in Shorts.
                    </p>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleOpenUpload}
                      className="h-11 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <CloudUpload className="w-4 h-4" />
                      <span>{user ? 'Upload Video' : 'Sign In & Upload Video'}</span>
                    </button>
                  </div>
                </div>
              ) : rankedLongVideos.length === 0 && rankedHomeShorts.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] py-14 px-6 text-center space-y-3">
                  <p className="text-base font-semibold text-neutral-900 dark:text-white">
                    No matching videos found
                  </p>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">
                    Try another search term or switch back to All categories.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveCategory('All');
                    }}
                    className="h-10 px-4 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="space-y-7 sm:space-y-8">
                  {rankedLongVideos.length === 0 && rankedHomeShorts.length > 0 && (
                    <>
                      <ShortsShelf
                        title={selectedInterests.length > 0 || user ? 'Shorts for You' : 'Shorts'}
                        shorts={rankedHomeShorts.slice(0, 5)}
                        onSelectShort={handleSelectVideo}
                        onSeeAll={() => handleNavigate('shorts')}
                      />
                      <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-[#13151B] py-12 px-6 text-center space-y-3">
                        <h1 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
                          No long videos (2+ min) uploaded yet
                        </h1>
                        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
                          Videos 2 minutes or longer appear in the main long-form grid. Upload a long-form video or explore Shorts above.
                        </p>
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={handleOpenUpload}
                            className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                          >
                            <CloudUpload className="w-4 h-4" />
                            <span>{user ? 'Upload Long Video' : 'Sign In & Upload'}</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {(() => {
                    const CHUNK_SIZE = 8;
                    const chunks: VideoItem[][] = [];
                    for (let i = 0; i < rankedLongVideos.length; i += CHUNK_SIZE) {
                      chunks.push(rankedLongVideos.slice(i, i + CHUNK_SIZE));
                    }

                    return chunks.map((chunk, chunkIdx) => {
                      const shelfStart = chunkIdx * 5;
                      const shelfSlice = rankedHomeShorts.slice(shelfStart, shelfStart + 5);
                      const shouldShowShelf =
                        chunkIdx === 0
                          ? shelfSlice.length > 0
                          : shelfSlice.length >= 3;
                      const shelfTitle =
                        chunkIdx === 0
                          ? selectedInterests.length > 0 || user
                            ? 'Shorts for You'
                            : 'Shorts'
                          : 'More Recommended Shorts';

                      return (
                        <div key={`feed-chunk-${chunkIdx}`} className="space-y-7 sm:space-y-8">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7 sm:gap-y-8">
                            {chunk.map((video) => (
                              <VideoCard
                                key={video.id}
                                video={video}
                                userReaction={
                                  likedVideoIds.has(video.id)
                                    ? 'like'
                                    : dislikedVideoIds.has(video.id)
                                    ? 'dislike'
                                    : null
                                }
                                onSelectVideo={handleSelectVideo}
                                onReact={handleReactToVideo}
                              />
                            ))}
                          </div>

                          {shouldShowShelf && (
                            <ShortsShelf
                              title={shelfTitle}
                              shorts={shelfSlice}
                              onSelectShort={handleSelectVideo}
                              onSeeAll={() => handleNavigate('shorts')}
                            />
                          )}
                        </div>
                      );
                    });
                  })()}

                  {loadingMore && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="space-y-3 animate-pulse">
                          <div className="aspect-video -mx-4 sm:mx-0 sm:rounded-xl bg-neutral-200 dark:bg-white/[0.06]" />
                          <div className="flex gap-3">
                            <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-white/[0.06] shrink-0" />
                            <div className="flex-1 space-y-2">
                              <div className="h-4 w-4/5 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                              <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-white/[0.06]" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {hasMoreVideos && !loadingMore && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={handleLoadMore}
                        className="min-h-[44px] px-6 rounded-xl bg-neutral-100 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.14] text-neutral-900 dark:text-white text-xs font-semibold transition-colors"
                      >
                        Load More Videos
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {route === 'shorts' && (
            <ShortsView
              shorts={rankedAllShorts}
              loading={loadingFeed}
              initialShortId={selectedShortId}
              currentUser={user}
              subscribedChannelIds={subscribedChannelIds}
              subscriptionPreferences={subscriptionPreferences}
              likedVideoIds={likedVideoIds}
              dislikedVideoIds={dislikedVideoIds}
              onToggleSubscribe={handleToggleSubscribe}
              onChangeSubscriptionPreference={handleChangeSubscriptionPreference}
              onVideoUpdated={handleVideoUpdated}
              onVideoDeleted={handleVideoDeleted}
              onRecordView={handleRecordView}
              onWatchProgress={handleWatchProgress}
              onReactionChanged={handleReactionChanged}
              onShowNotice={showNotice}
              onPromptSignIn={handleSignIn}
              onOpenUpload={handleOpenUpload}
              onBackHome={() => handleNavigate('home')}
            />
          )}

          {route === 'watch' && activeWatchVideo && (
            <WatchView
              video={activeWatchVideo}
              upNextVideos={upNextVideos}
              currentUser={user}
              subscribedChannelIds={subscribedChannelIds}
              subscriptionPreferences={subscriptionPreferences}
              initialReaction={
                likedVideoIds.has(activeWatchVideo.id)
                  ? 'like'
                  : dislikedVideoIds.has(activeWatchVideo.id)
                  ? 'dislike'
                  : null
              }
              likedVideoIds={likedVideoIds}
              dislikedVideoIds={dislikedVideoIds}
              initialTimeSec={watchResumeTime}
              initialAutoPlay={watchAutoPlay}
              onMinimize={handleMinimizeWatchPlayer}
              onPlaybackStateChange={handleWatchPlaybackStateChange}
              onSelectVideo={handleSelectVideo}
              onReactVideo={handleReactToVideo}
              onToggleSubscribe={handleToggleSubscribe}
              onChangeSubscriptionPreference={handleChangeSubscriptionPreference}
              onVideoUpdated={handleVideoUpdated}
              onVideoDeleted={handleVideoDeleted}
              onRecordView={handleRecordView}
              onWatchProgress={handleWatchProgress}
              onReactionChanged={handleReactionChanged}
              onShowNotice={showNotice}
              onPromptSignIn={handleSignIn}
            />
          )}

          {route === 'watch' && !activeWatchVideo && (
            <div className="max-w-lg mx-auto px-6 py-20 text-center space-y-4">
              <h1 className="font-display text-xl font-bold">Video unavailable</h1>
              <p className="text-sm text-neutral-500">
                This video could not be found in Firestore or is no longer public.
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('home')}
                className="h-10 px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
              >
                Back to Home
              </button>
            </div>
          )}

          {route === 'subscriptions' && (
            <SubscriptionsView
              currentUser={user}
              subscriptions={subscriptions}
              subscriptionPreferences={subscriptionPreferences}
              videos={videos}
              likedVideoIds={likedVideoIds}
              dislikedVideoIds={dislikedVideoIds}
              loading={loadingFeed}
              onSelectVideo={handleSelectVideo}
              onReactVideo={handleReactToVideo}
              onToggleSubscribe={handleToggleSubscribe}
              onChangeSubscriptionPreference={handleChangeSubscriptionPreference}
              onPromptSignIn={handleSignIn}
              onExploreHome={() => handleNavigate('home')}
            />
          )}

          {route === 'you' && (
            <YouView
              currentUser={user}
              channel={myChannel}
              userPrivate={userPrivate}
              theme={theme}
              videos={videos}
              likedVideoIds={likedVideoIds}
              dislikedVideoIds={dislikedVideoIds}
              defaultCreatorPref={defaultCreatorPref}
              onToggleTheme={() =>
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
              onChannelUpdated={(updated) => setMyChannel(updated)}
              onConfigSaved={(cloudName, uploadPreset) =>
                setUserPrivate((prev) =>
                  prev
                    ? {
                        ...prev,
                        cloudinaryCloudName: cloudName,
                        cloudinaryUploadPreset: uploadPreset,
                      }
                    : prev
                )
              }
              onPrefChanged={(pref) => setDefaultCreatorPref(pref)}
              onSelectVideo={handleSelectVideo}
              onSelectVideoById={handleSelectVideoById}
              onReactVideo={handleReactToVideo}
              onOpenUpload={handleOpenUpload}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onShowNotice={showNotice}
            />
          )}
        </main>
      </div>

      {/* Mobile 5-Icon Bottom Footer Bar */}
      <BottomNav
        activeRoute={route}
        onNavigate={handleNavigate}
        onOpenUpload={handleOpenUpload}
      />

      {/* Floating Mini Player (docked above bottom nav on mobile, bottom-right floating on desktop) */}
      {miniPlayerState && route !== 'watch' && (
        <FloatingMiniPlayer
          video={miniPlayerState.video}
          initialTimeSec={miniPlayerState.currentTimeSec}
          initialPlaying={miniPlayerState.isPlaying}
          hiddenForModal={createFlowStep !== 'closed' || route === 'shorts'}
          onExpand={handleExpandMiniPlayer}
          onClose={handleCloseMiniPlayer}
          onWatchProgress={(watched, dur) =>
            handleWatchProgress(miniPlayerState.video, watched, dur)
          }
        />
      )}

      {createFlowStep === 'camera' && (
        <CreateCameraModal
          hasDraft={Boolean(myChannel && hasUploadDraft(myChannel.id))}
          onClose={() => setCreateFlowStep('closed')}
          onMediaCaptured={(payload) => {
            setCapturedMedia(payload);
            setResumeDraftData(null);
            setEditorInitialMode('file');
            setCreateFlowStep('editor');
          }}
          onOpenUrlUpload={() => {
            setCapturedMedia(null);
            setResumeDraftData(null);
            setEditorInitialMode('url');
            setCreateFlowStep('editor');
          }}
          onResumeDraft={() => {
            if (!myChannel) return;
            const draft = loadUploadDraft(myChannel.id);
            if (!draft) return;
            setCapturedMedia(null);
            setResumeDraftData(draft);
            setEditorInitialMode(draft.mode);
            setCreateFlowStep('editor');
          }}
        />
      )}

      {createFlowStep === 'editor' && myChannel && userPrivate && (
        <UploadModal
          channel={myChannel}
          userPrivate={userPrivate}
          initialFile={capturedMedia?.file || null}
          initialDurationSec={capturedMedia?.durationSec || 0}
          initialSource={
            capturedMedia
              ? capturedMedia.source
              : editorInitialMode === 'url'
              ? 'url'
              : undefined
          }
          initialMode={editorInitialMode}
          initialDraft={resumeDraftData}
          onBackToCamera={() => {
            setCapturedMedia(null);
            setResumeDraftData(null);
            setCreateFlowStep('camera');
          }}
          onClose={() => {
            setCapturedMedia(null);
            setResumeDraftData(null);
            setCreateFlowStep('closed');
          }}
          onPublished={(created) => {
            setVideos((prev) => [created, ...prev]);
            setMyChannel((prev) =>
              prev ? { ...prev, videoCount: prev.videoCount + 1 } : prev
            );
            const shortUpload = isShortVideo(created);
            showNotice(
              shortUpload ? 'Short published to Shorts.' : 'Long video published to Home.'
            );
            if (created.visibility === 'public') {
              handleSelectVideo(created);
            }
          }}
          onConfigSaved={(cloudName, uploadPreset) =>
            setUserPrivate((prev) =>
              prev
                ? {
                    ...prev,
                    cloudinaryCloudName: cloudName,
                    cloudinaryUploadPreset: uploadPreset,
                  }
                : prev
            )
          }
        />
      )}
    </div>
  );
}
