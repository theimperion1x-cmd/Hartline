import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  Check,
  CloudUpload,
  HardDrive,
  LogOut,
  Moon,
  Paintbrush,
  Palette,
  Shield,
  Sun,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { getDefaultCloudinaryConfig, uploadMediaToCloudinary } from '../lib/cloudinary';
import { requestWebPushToken } from '../lib/messaging';
import {
  clearWatchHistory,
  updateChannelProfile,
  updateCloudinarySettings,
  updateNotificationPreferences,
} from '../services/hartlineService';
import { ChannelAvatar } from './ChannelAvatar';
import {
  Channel,
  CreatorNotificationPreference,
  UserPrivate,
} from '../types/hartline';

interface SettingsViewProps {
  currentUser: User | null;
  channel: Channel | null;
  userPrivate: UserPrivate | null;
  theme: 'dark' | 'light';
  defaultCreatorPref: CreatorNotificationPreference;
  onBack: () => void;
  onToggleTheme: () => void;
  onChannelUpdated: (channel: Channel) => void;
  onConfigSaved: (cloudName: string, uploadPreset: string) => void;
  onPrefChanged: (pref: CreatorNotificationPreference) => void;
  onHistoryCleared: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onShowNotice: (msg: string) => void;
}

const BANNER_COLORS = [
  { label: 'Rose', value: '#E11D48' },
  { label: 'Indigo', value: '#6366F1' },
  { label: 'Blue', value: '#2563EB' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Slate', value: '#334155' },
];

export function SettingsView({
  currentUser,
  channel,
  userPrivate,
  theme,
  defaultCreatorPref,
  onBack,
  onToggleTheme,
  onChannelUpdated,
  onConfigSaved,
  onPrefChanged,
  onHistoryCleared,
  onSignIn,
  onSignOut,
  onShowNotice,
}: SettingsViewProps) {
  const defaults = getDefaultCloudinaryConfig();

  // Channel Profile State
  const [displayName, setDisplayName] = useState(channel?.displayName || '');
  const [handle, setHandle] = useState(channel?.handle || '');
  const [bio, setBio] = useState(channel?.bio || '');
  const [bannerColor, setBannerColor] = useState(channel?.bannerColor || '#E11D48');
  const [avatarUrl, setAvatarUrl] = useState(channel?.avatarUrl || currentUser?.photoURL || '');
  const [bannerImageUrl, setBannerImageUrl] = useState(channel?.bannerImageUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  // Notifications State
  const [creatorPref, setCreatorPref] =
    useState<CreatorNotificationPreference>(defaultCreatorPref);
  const [requestingPush, setRequestingPush] = useState(false);

  // Privacy State
  const [clearingHistory, setClearingHistory] = useState(false);

  const handleLogoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onShowNotice('Please select a valid image file for the channel logo.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onShowNotice('Logo image must be under 10MB.');
      return;
    }
    setUploadingLogo(true);
    try {
      const result = await uploadMediaToCloudinary(file, {
        cloudName: userPrivate?.cloudinaryCloudName || 'cthyyvj7',
        uploadPreset: userPrivate?.cloudinaryUploadPreset || 'hearthline_upload',
      });
      setAvatarUrl(result.secureUrl);
      onShowNotice('Channel logo uploaded. Click Save Profile to apply.');
    } catch (err) {
      onShowNotice(err instanceof Error ? err.message : 'Failed to upload channel logo.');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleBannerSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onShowNotice('Please select a valid image file for the channel banner.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onShowNotice('Banner image must be under 15MB.');
      return;
    }
    setUploadingBanner(true);
    try {
      const result = await uploadMediaToCloudinary(file, {
        cloudName: userPrivate?.cloudinaryCloudName || 'cthyyvj7',
        uploadPreset: userPrivate?.cloudinaryUploadPreset || 'hearthline_upload',
      });
      setBannerImageUrl(result.secureUrl);
      onShowNotice('Channel banner uploaded. Click Save Profile to apply.');
    } catch (err) {
      onShowNotice(err instanceof Error ? err.message : 'Failed to upload channel banner.');
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !channel) return;
    setSavingProfile(true);
    try {
      const updated = await updateChannelProfile(currentUser.uid, {
        displayName: displayName.trim(),
        handle: handle.trim(),
        bio: bio.trim(),
        bannerColor,
        avatarUrl,
        bannerImageUrl,
      });
      onChannelUpdated(updated);
      onShowNotice('Channel profile updated.');
    } catch (err) {
      onShowNotice(err instanceof Error ? err.message : 'Failed to update channel profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePreferenceSelect = async (pref: CreatorNotificationPreference) => {
    setCreatorPref(pref);
    onPrefChanged(pref);
    if (!currentUser) return;
    try {
      await updateNotificationPreferences(currentUser.uid, {
        defaultCreatorPreference: pref,
      });
      onShowNotice(`Default notification preference: ${pref}.`);
    } catch {
      // non-fatal
    }
  };

  const handleEnablePush = async () => {
    if (!currentUser) return;
    setRequestingPush(true);
    try {
      const res = await requestWebPushToken();
      if (res.token) {
        await updateNotificationPreferences(currentUser.uid, {
          pushEnabled: true,
          fcmToken: res.token,
        });
        onShowNotice('Push notifications enabled for this device.');
      } else if (res.needsVapidKey) {
        onShowNotice('Push ready. In-app notifications will always trigger.');
      } else if (res.permission === 'denied') {
        onShowNotice('Notifications blocked in browser permissions.');
      } else {
        onShowNotice('Push notifications updated.');
      }
    } catch (err) {
      onShowNotice(
        err instanceof Error ? err.message : 'Unable to enable push notifications.'
      );
    } finally {
      setRequestingPush(false);
    }
  };

  const handleClearHistory = async () => {
    if (!currentUser || clearingHistory) return;
    setClearingHistory(true);
    try {
      await clearWatchHistory(currentUser.uid);
      onHistoryCleared();
      onShowNotice('Watch history cleared.');
    } catch (err) {
      onShowNotice(err instanceof Error ? err.message : 'Failed to clear watch history.');
    } finally {
      setClearingHistory(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-white/[0.08] pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to You Page"
            className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold text-neutral-900 dark:text-white">
              Settings
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Manage your profile, storage, theme, and notification preferences
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* 1. Profile & Channel Information */}
        {currentUser && channel ? (
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-rose-500" />
              <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                Channel Profile
              </h2>
            </div>

            <div className="space-y-4 pb-2 border-b border-neutral-200 dark:border-white/[0.08]">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Channel Banner Image
              </label>
              <div className="relative w-full h-32 sm:h-40 rounded-2xl overflow-hidden bg-neutral-100 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] flex items-center justify-center">
                {bannerImageUrl ? (
                  <img
                    src={bannerImageUrl}
                    alt="Channel Banner Preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center"
                    style={{ backgroundColor: bannerColor }}
                  >
                    <span className="text-xs font-semibold text-white/90">
                      Banner Preview (Accent Color)
                    </span>
                  </div>
                )}
                <div className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                  <label className="h-9 px-4 rounded-xl bg-white text-neutral-900 text-xs font-semibold shadow-md cursor-pointer inline-flex items-center gap-1.5 hover:bg-neutral-100 transition-colors">
                    <CloudUpload className="w-4 h-4 text-rose-500" />
                    <span>{uploadingBanner ? 'Uploading...' : 'Upload Banner'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleBannerSelect}
                      disabled={uploadingBanner}
                    />
                  </label>
                  {bannerImageUrl && (
                    <button
                      type="button"
                      onClick={() => setBannerImageUrl('')}
                      className="h-9 px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold shadow-md hover:bg-rose-500 transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <p className="text-[11px] text-neutral-500">Recommended aspect ratio: 16:5 (Max 15MB)</p>
                <label className="text-xs font-semibold text-rose-600 dark:text-rose-400 cursor-pointer hover:underline">
                  <span>{uploadingBanner ? 'Uploading...' : 'Browse banner image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleBannerSelect}
                    disabled={uploadingBanner}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-4 pb-2 border-b border-neutral-200 dark:border-white/[0.08]">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Channel Logo / Profile Picture
              </label>
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-neutral-300 dark:border-white/[0.12] bg-neutral-100 dark:bg-[#111318] shrink-0 flex items-center justify-center">
                  <ChannelAvatar name={displayName || 'Creator'} src={avatarUrl} size="xl" />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="h-9 px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:bg-rose-500 transition-colors">
                      <CloudUpload className="w-4 h-4" />
                      <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleLogoSelect}
                        disabled={uploadingLogo}
                      />
                    </label>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl('')}
                        className="h-9 px-3 rounded-xl border border-neutral-300 dark:border-white/[0.12] text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors"
                      >
                        Remove Logo
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-500">Square 1:1 image recommended (Max 10MB)</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Handle
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white font-mono focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                Channel Bio
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell viewers what your channel is about..."
                className="w-full p-3 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500 resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Banner Accent Color
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {BANNER_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setBannerColor(c.value)}
                    title={c.label}
                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                      bannerColor === c.value
                        ? 'border-neutral-900 dark:border-white scale-110'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="h-10 px-5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        ) : null}

        {/* 2. Appearance & Theme */}
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-rose-500" />
            <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              Appearance
            </h2>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                Theme Mode
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Choose between Dark and Light mode
              </p>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="h-10 px-4 rounded-xl border border-neutral-300 dark:border-white/[0.12] hover:bg-neutral-100 dark:hover:bg-white/[0.08] text-xs font-semibold text-neutral-900 dark:text-white inline-flex items-center gap-2 transition-colors"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-indigo-500" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>
        </div>



        {/* 4. Notifications */}
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-rose-500" />
            <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              Notification Preferences
            </h2>
          </div>

          <div>
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
              Default Subscription Bell Preference
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(['all', 'personalized', 'none'] as const).map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => void handlePreferenceSelect(pref)}
                  className={`h-10 px-3 rounded-xl text-xs font-semibold capitalize transition-colors ${
                    creatorPref === pref
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  {pref}
                </button>
              ))}
            </div>
          </div>

          {currentUser && (
            <div className="pt-2 border-t border-neutral-200 dark:border-white/[0.06] flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Push Notifications
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Receive browser notifications for new uploads and likes
                </p>
              </div>
              <button
                type="button"
                disabled={requestingPush}
                onClick={handleEnablePush}
                className="h-9 px-4 rounded-xl border border-neutral-300 dark:border-white/[0.12] hover:bg-neutral-100 dark:hover:bg-white/[0.08] text-xs font-semibold text-neutral-900 dark:text-white transition-colors"
              >
                {requestingPush ? 'Enabling...' : 'Enable Push'}
              </button>
            </div>
          )}
        </div>

        {/* 5. History & Privacy */}
        {currentUser && (
          <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-rose-500" />
              <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                Privacy & Data
              </h2>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Watch History
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Delete all videos recorded in your personal watch history
                </p>
              </div>

              <button
                type="button"
                disabled={clearingHistory}
                onClick={handleClearHistory}
                className="h-10 px-4 rounded-xl bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{clearingHistory ? 'Clearing...' : 'Clear History'}</span>
              </button>
            </div>
          </div>
        )}

        {/* 6. Account & Authentication */}
        <div className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-rose-500" />
            <h2 className="font-display text-base font-bold text-neutral-900 dark:text-white">
              Account
            </h2>
          </div>

          {currentUser ? (
            <div className="space-y-3">
              <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
                <p>
                  Signed in as <strong className="text-neutral-900 dark:text-white">{currentUser.email}</strong>
                </p>
                <p className="font-mono text-[11px] text-neutral-500 truncate">
                  UID: {currentUser.uid}
                </p>
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="h-10 px-4 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Not Signed In
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Sign in with Google to sync your channel and settings
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
              >
                Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
