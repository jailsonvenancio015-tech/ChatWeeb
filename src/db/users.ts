import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { appAccounts, users } from './schema.ts';

export async function getOrCreateFirebaseUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? null,
        photoUrl: params.photoUrl ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? null,
          photoUrl: params.photoUrl ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function findAccountByFirebaseUid(uid: string) {
  try {
    const rows = await db
      .select()
      .from(appAccounts)
      .where(eq(appAccounts.firebaseUid, uid))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database account lookup failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
