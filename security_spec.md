# Security Specification — SonuLucky App

## 1. Data Invariants
- Every user PII record (`/users/{userId}/private/{docId}`) is readable and writable strictly by `request.auth.uid == userId`.
- Every `/chats/{chatId}`, `/vaultItems/{itemId}`, and `/calls/{callId}` document is owned by `ownerUid == request.auth.uid` and cannot be read, listed, updated, or deleted by any other user.
- Every `/chats/{chatId}/messages/{messageId}` subcollection document validates parent `/chats/{chatId}` ownership via `get()` and enforces `senderUid == request.auth.uid`.
- Every `createdAt` and `updatedAt` timestamp must equal `request.time`.
- All document IDs are validated with `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, max 128 chars), and every string enforces explicit `.size()` bounds.

## 2. Adversarial Payloads Guarded Against
1. Unauthenticated read/write on `/users`, `/chats`, `/vaultItems`, `/calls`, `/updates`.
2. Cross-user `get` or `list` on `/users/{otherUid}/private/info` (PII isolation).
3. Cross-user `list` on `/chats` without `ownerUid == request.auth.uid`.
4. Shadow field injection (`{ isAdmin: true }` or `{ isVerified: true }`) on user profile creation or chat update.
5. Identity spoofing (`ownerUid: "victim_uid"`) during `create`.
6. Modifying immutable `ownerUid` or `createdAt` during `update`.
7. Client-forged timestamps (`createdAt` != `request.time`).
8. Oversized ID poisoning (`1.5KB` document ID string).
9. Oversized message body (`> 4000` chars) causing resource exhaustion.
10. Invalid `mediaType` or `callType` enum values.
11. Unverified account mutation (`email_verified != true` when using Firebase email tokens).
12. Orphaned message creation inside a non-existent parent `/chats/{chatId}` document.
