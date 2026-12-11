import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  LogOut,
  Moon,
  Palette,
  Shield,
  Sun,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { useState } from 'react';
import { requestWebPushToken } from '../lib/messaging';
import {
  clearWatchHistory,
  updateNotificationPreferences,
} from '../services/hartlineService';
import {
  CreatorNotificationPreference,
} from '../types/hartline';

interface SettingsViewProps {
  currentUser: User | null;
  theme: 'dark' | 'light';
  defaultCreatorPref: CreatorNotificationPreference;
  onBack: () => void;
  onToggleTheme: () => void;
  onPrefChanged: (pref: CreatorNotificationPreference) => void;
  onHistoryCleared: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onShowNotice: (msg: string) => void;
}

export function SettingsView({
  currentUser,
  theme,
  defaultCreatorPref,
  onBack,
  onToggleTheme,
  onPrefChanged,
  onHistoryCleared,
  onSignIn,
  onSignOut,
  onShowNotice,
}: SettingsViewProps) {
  // Notifications State
  const [creatorPref, setCreatorPref] =
    useState<CreatorNotificationPreference>(defaultCreatorPref);
  const [requestingPush, setRequestingPush] = useState(false);

  // Privacy State
  const [clearingHistory, setClearingHistory] = useState(false);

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
              Manage your account, theme, and notification preferences
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-6">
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
