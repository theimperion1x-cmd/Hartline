import { CloudUpload, User as UserIcon } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { uploadMediaToCloudinary } from '../lib/cloudinary';
import { updateChannelProfile } from '../services/hartlineService';
import { Channel, UserPrivate } from '../types/hartline';
import { ChannelAvatar } from './ChannelAvatar';

interface ChannelProfileEditorProps {
  currentUserId: string;
  channel: Channel;
  userPrivate: UserPrivate | null;
  onSaved: (channel: Channel) => void;
  onCancel: () => void;
  onShowNotice: (message: string) => void;
}

const BANNER_COLORS = [
  { label: 'Rose', value: '#E11D48' },
  { label: 'Indigo', value: '#6366F1' },
  { label: 'Blue', value: '#2563EB' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Slate', value: '#334155' },
];

export function ChannelProfileEditor({
  currentUserId,
  channel,
  userPrivate,
  onSaved,
  onCancel,
  onShowNotice,
}: ChannelProfileEditorProps) {
  const [displayName, setDisplayName] = useState(channel.displayName);
  const [handle, setHandle] = useState(channel.handle);
  const [bio, setBio] = useState(channel.bio || '');
  const [bannerColor, setBannerColor] = useState(channel.bannerColor || '#E11D48');
  const [avatarUrl, setAvatarUrl] = useState(channel.avatarUrl || '');
  const [bannerImageUrl, setBannerImageUrl] = useState(channel.bannerImageUrl || '');
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const uploadImage = async (file: File, kind: 'logo' | 'banner') => {
    if (!file.type.startsWith('image/')) {
      onShowNotice(`Please select a valid image file for the channel ${kind}.`);
      return;
    }
    if (file.size > (kind === 'logo' ? 10 : 15) * 1024 * 1024) {
      onShowNotice(`${kind === 'logo' ? 'Logo' : 'Banner'} image is too large.`);
      return;
    }

    if (kind === 'logo') setUploadingLogo(true);
    else setUploadingBanner(true);

    try {
      const result = await uploadMediaToCloudinary(file, {
        cloudName: userPrivate?.cloudinaryCloudName || 'cthyyvj7',
        uploadPreset: userPrivate?.cloudinaryUploadPreset || 'hearthline_upload',
      });
      if (kind === 'logo') setAvatarUrl(result.secureUrl);
      else setBannerImageUrl(result.secureUrl);
      onShowNotice(`Channel ${kind} uploaded. Save changes to apply.`);
    } catch (error) {
      onShowNotice(error instanceof Error ? error.message : `Failed to upload channel ${kind}.`);
    } finally {
      if (kind === 'logo') setUploadingLogo(false);
      else setUploadingBanner(false);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!displayName.trim()) {
      onShowNotice('Channel display name is required.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateChannelProfile(currentUserId, {
        displayName: displayName.trim(),
        handle: handle.trim(),
        bio: bio.trim(),
        bannerColor,
        avatarUrl,
        bannerImageUrl,
      });
      onSaved(updated);
    } catch (error) {
      onShowNotice(error instanceof Error ? error.message : 'Failed to update channel profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 dark:border-white/[0.08] pb-4">
        <div className="flex items-center gap-2">
          <UserIcon className="w-5 h-5 text-rose-500" />
          <div>
            <h1 className="font-display text-xl font-bold text-neutral-900 dark:text-white">
              Edit Channel
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Update your public channel profile
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="h-9 px-4 rounded-xl border border-neutral-300 dark:border-white/[0.12] text-xs font-semibold"
        >
          Cancel
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#151820] p-5 sm:p-6 space-y-5"
      >
        <div className="space-y-3">
          <label className="block text-xs font-semibold">Channel Banner Image</label>
          <div className="relative w-full h-32 sm:h-40 rounded-2xl overflow-hidden border border-neutral-300 dark:border-white/[0.12]">
            {bannerImageUrl ? (
              <img src={bannerImageUrl} alt="Channel banner preview" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full" style={{ backgroundColor: bannerColor }} />
            )}
            <label className="absolute right-3 bottom-3 h-9 px-4 rounded-xl bg-white text-neutral-900 text-xs font-semibold shadow-md cursor-pointer inline-flex items-center gap-1.5">
              <CloudUpload className="w-4 h-4 text-rose-500" />
              <span>{uploadingBanner ? 'Uploading...' : 'Upload Banner'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingBanner}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadImage(file, 'banner');
                  event.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-semibold">Channel Logo / Profile Image</label>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-neutral-300 dark:border-white/[0.12]">
              <ChannelAvatar name={displayName || 'Creator'} src={avatarUrl} size="xl" />
            </div>
            <label className="h-9 px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
              <CloudUpload className="w-4 h-4" />
              <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingLogo}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadImage(file, 'logo');
                  event.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Display Name</label>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Channel Handle</label>
            <input
              type="text"
              required
              maxLength={40}
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Channel Bio</label>
          <textarea
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            className="w-full p-3 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] resize-y"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5">Banner Accent Color</label>
          <div className="flex flex-wrap items-center gap-2">
            {BANNER_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                title={color.label}
                onClick={() => setBannerColor(color.value)}
                className={`w-8 h-8 rounded-full border-2 ${
                  bannerColor === color.value
                    ? 'border-neutral-900 dark:border-white scale-110'
                    : 'border-transparent'
                }`}
                style={{ backgroundColor: color.value }}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 px-5 rounded-xl border border-neutral-300 dark:border-white/[0.12] text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
