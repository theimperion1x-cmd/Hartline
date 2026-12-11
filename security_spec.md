# HARTLINE Security Specification

## 1. Data Invariants
1. **PII Isolation**: `users/{userId}` and `userNotificationPreferences/{userId}` contain private account fields (`email`, Cloudinary presets, FCM push token) and are readable/writable strictly by `request.auth.uid == userId` (`allow list: if false`). Public creator profiles live in `channels/{channelId}` with zero PII.
2. **Channel Ownership**: A channel document at `channels/{channelId}` must have `channelId == request.auth.uid` and `ownerId == request.auth.uid` on creation. `ownerId` and `createdAt` are immutable.
3. **Video Ownership & Relational Gate**: A video document must reference an existing `channels/{channelId}` owned by `request.auth.uid` (`channelId == request.auth.uid`). `channelId` and `createdAt` are immutable. Unlisted videos (`visibility == 'unlisted'`) can never be listed or read by non-owners.
4. **Comment Master Gate & Atomicity**: A comment (or reply) under `videos/{videoId}/comments/{commentId}` requires the parent `videos/{videoId}` document to exist and be `public` (or owned by the caller), must bind `authorId == request.auth.uid`, and must atomically keep `videos/{videoId}.commentsCount` in sync.
5. **Reaction & Persistent Like Atomicity**: A reaction under `videos/{videoId}/reactions/{userId}` can only be written by `userId == request.auth.uid` and must atomically pair with a `videos/{videoId}` `likesCount`/`dislikesCount` delta of `<= 1` (`existsAfter` / `getAfter` check). Dedicated `videoLikes/{videoId}_{userId}` and `shortsLikes/{videoId}_{userId}` collections enforce deterministic IDs, verified user ownership (`userId == request.auth.uid`), existing parent video check, and `allow update: if false` so double-tapping a Short never duplicates or corrupts like records.
6. **Subscription & Creator Notification Bell Integrity**: Subscription documents at `subscriptions/{subId}` must use deterministic ID `{subscriberId}_{channelId}`, bind `subscriberId == request.auth.uid`, verify the target channel exists, validate `notificationPreference in ['all', 'personalized', 'none']`, and restrict reads/lists strictly to the subscriber or the target channel owner (`resource.data.subscriberId == request.auth.uid || resource.data.channelId == request.auth.uid`). Creator preference updates are also mirrored under `userNotificationPreferences/{userId}/creators/{channelId}` strictly owned by `userId`.
7. **Notification Center Isolation & Anti-Spam**: `notifications/{notificationId}` is strictly readable, updatable (`['isRead', 'readAt']` only), and deletable only by `resource.data.recipientId == request.auth.uid`. Client creation enforces `actorId == request.auth.uid`, `recipientId != request.auth.uid`, `isRead == false`, `createdAt == request.time`, forbids client-side `'system'` announcements, and verifies active subscription with `notificationPreference != 'none'` for creator upload/live alerts.
8. **History & Watch Later Isolation**: `users/{userId}/history/{videoId}` and `users/{userId}/saved/{videoId}` are strictly private to `userId == request.auth.uid`.
9. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen+" Adversarial Payloads
1. **Shadow Field Injection on Video**: Create `videos/vid_1` with `{ ..., isFeaturedAdmin: true }` -> `PERMISSION_DENIED` (`hasOnly` rejects extra key).
2. **Identity Spoofing on Channel**: Create `channels/other_uid` while signed in as `attacker_uid` -> `PERMISSION_DENIED` (`channelId == request.auth.uid`).
3. **PII Blanket Read**: `get` or `list` on `users/victim_uid` or `userNotificationPreferences/victim_uid` as `attacker_uid` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: Attempt to create a video or notification when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
5. **Unlisted Video Scraping**: `list` query on `videos` without `visibility == 'public'` filter (or `get` on an `unlisted` video by non-owner) -> `PERMISSION_DENIED`.
6. **Orphaned Video Creation**: Create `videos/vid_2` when `channels/{channelId}` does not exist -> `PERMISSION_DENIED` (`exists()` check).
7. **Immutable Field Tampering**: Update `videos/vid_1` changing `channelId` or `createdAt` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Create `videos/vid_3` with client-backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Create `videos/` or `shortsLikes/` with invalid/non-deterministic ID -> `PERMISSION_DENIED` (`isValidId()` / `{videoId}_{userId}`).
10. **Value Poisoning on Video Update**: Update `videos/vid_1` setting `title` to a 5,000-character string or `viewsCount: -50` -> `PERMISSION_DENIED` (`isValidVideo()`).
11. **Comment Author Spoofing**: Create comment with `authorId: 'someone_else'` -> `PERMISSION_DENIED`.
12. **Subscription List Scraping**: `list` `subscriptions` belonging to another user as an unrelated `attacker_uid` -> `PERMISSION_DENIED`.
13. **Notification Opt-Out Bypass**: Creator sends `video_upload` notification to a user whose `subscriptions/{subId}.notificationPreference == 'none'` -> `PERMISSION_DENIED`.
14. **System Notification Forgery**: Client attempts to create a notification with `type: 'system'` -> `PERMISSION_DENIED`.
