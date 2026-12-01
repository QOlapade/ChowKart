# ChowKart Firestore Security Specification

## 1. Data Invariants
1. Every user profile (`/users/{userId}`) and its nested plans, grocery items, planned meals, and Chowie chat threads/messages belong strictly to `userId == request.auth.uid`.
2. Users cannot assign themselves admin roles or modify `/admins/{uid}` documents.
3. Timestamps (`createdAt`, `updatedAt`) are enforced server-side via `request.time`. `createdAt` and ownership fields (`uid`, `userId`, `planId`, `threadId`, `submittedByUid`) are immutable after creation.
4. Community price contributions (`/priceContributions/{id}`) are always created with `moderationStatus == 'pending'` and `submittedByUid == request.auth.uid`, and can only be read by the contributor or an admin (never exposed publicly to scrape contributor UIDs).
5. Only verified administrators (`isAdmin()`) may create, update, or delete `/markets`, `/marketPrices`, `/foodCatalog`, `/mealCatalog`, or moderate `/priceContributions`.
6. Unbounded arrays are prohibited; all list fields have strict `.size()` upper bounds and type checks.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Cross-Account Profile Read**: User B attempts `get` on `/users/userA`.
2. **Cross-Account Plan List**: User B attempts `list` on `/users/userA/plans`.
3. **Ghost Role Injection**: User A creates `/users/userA` with an extra shadow field `isAdmin: true`.
4. **UID Spoofing on Plan Create**: User B attempts to create `/users/userA/plans/p1` with `userId: 'userA'`.
5. **Orphaned Sub-Item**: User A attempts to create `/users/userA/plans/nonexistent/groceryItems/g1`.
6. **Admin Spoof Without Verified Email**: Unverified email token matching admin email attempts to write `/marketPrices/mp1`.
7. **Auto-Verified Price Contribution**: User A submits `/priceContributions/c1` with `moderationStatus: 'approved'`.
8. **Contributor Self-Approval**: User A updates `/priceContributions/c1` changing `moderationStatus` from `'pending'` to `'approved'`.
9. **Public Scraping of Contributions**: User B attempts `list` on `/priceContributions` without owning them or being admin.
10. **Denial-of-Wallet ID Poisoning**: User A attempts to create a plan with a 1,500-character document ID.
11. **Timestamp Forgery**: User A creates `/users/userA/plans/p1` with a backdated `createdAt` instead of `request.time`.
12. **Immutable Owner Tampering**: User A updates `/users/userA/plans/p1` changing `userId` to `'userB'`.
