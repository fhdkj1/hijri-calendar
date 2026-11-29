import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { UserNote } from '../utils/hijriCalendar';

// Firebase configuration for MIQAT Calendar Sync
const firebaseConfig = {
  projectId: "miqat-calendar-2026",
  appId: "1:973346546918:web:674efdf9123996a7b1c727",
  storageBucket: "miqat-calendar-2026.firebasestorage.app",
  apiKey: "AIzaSyDoD6n5EkqThtxvC8VruaORA8d6rrxPq1k",
  authDomain: "miqat-calendar-2026.firebaseapp.com",
  messagingSenderId: "973346546918",
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Google Auth Provider
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

/**
 * Sign in with Google.
 * Uses popup by default, with automatic redirect fallback for mobile browsers that block popups.
 */
export async function signInWithGoogle(): Promise<User | null> {
  const isMobileOrStandalone =
    typeof window !== 'undefined' &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error: any) {
    console.warn('Popup sign in failed, trying redirect:', error);
    // The user closed the popup on purpose: don't force a full-page redirect on them
    if (error.code === 'auth/popup-closed-by-user') return null;
    if (
      error.code === 'auth/popup-blocked' ||
      error.code === 'auth/cancelled-popup-request' ||
      isMobileOrStandalone
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

/**
 * Check if returning from redirect sign in
 */
export async function checkRedirectAuth(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result ? result.user : null;
  } catch (err) {
    console.error('Error handling redirect auth:', err);
    return null;
  }
}

/**
 * Sign out
 */
export async function logOut(): Promise<void> {
  await firebaseSignOut(auth);
}

/**
 * Listen to auth state changes
 */
export function onAuthChanged(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

/**
 * Real-time listener for user's Hijri notes in Cloud Firestore.
 * Automatically syncs any changes across devices.
 */
export function subscribeToUserNotes(
  userId: string,
  onNotesUpdated: (notes: UserNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const notesRef = collection(db, 'hijri_users', userId, 'notes');

  return onSnapshot(
    notesRef,
    (snapshot) => {
      const notes: UserNote[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        notes.push({
          id: docSnap.id,
          hijriYear: data.hijriYear,
          hijriMonth: data.hijriMonth,
          hijriDay: data.hijriDay,
          title: data.title,
          details: data.details || '',
          icon: data.icon || 'pin',
          createdAt: data.createdAt || new Date().toISOString(),
        });
      });
      // Sort newest first
      notes.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onNotesUpdated(notes);
    },
    (err) => {
      console.error('Firestore snapshot listener error:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Save or update a note in Cloud Firestore
 */
export async function saveNoteToCloud(userId: string, note: UserNote): Promise<void> {
  const noteRef = doc(db, 'hijri_users', userId, 'notes', note.id);
  await setDoc(noteRef, {
    hijriYear: note.hijriYear,
    hijriMonth: note.hijriMonth,
    hijriDay: note.hijriDay,
    title: note.title,
    details: note.details || '',
    icon: note.icon || 'pin',
    createdAt: note.createdAt,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
}

/**
 * Delete a note from Cloud Firestore
 */
export async function deleteNoteFromCloud(userId: string, noteId: string): Promise<void> {
  const noteRef = doc(db, 'hijri_users', userId, 'notes', noteId);
  await deleteDoc(noteRef);
}

/**
 * Migrate/merge local notes into Cloud Firestore when the user logs in
 */
export async function syncLocalNotesToCloud(userId: string, localNotes: UserNote[]): Promise<void> {
  if (!localNotes.length) return;

  const notesRef = collection(db, 'hijri_users', userId, 'notes');
  const existingDocs = await getDocs(notesRef);
  const existingIds = new Set(existingDocs.docs.map((d) => d.id));

  // One batched commit per 450 notes instead of one network round-trip per note
  const missing = localNotes.filter((n) => !existingIds.has(n.id));
  for (let i = 0; i < missing.length; i += 450) {
    const batch = writeBatch(db);
    const now = new Date().toISOString();
    for (const note of missing.slice(i, i + 450)) {
      batch.set(doc(notesRef, note.id), {
        hijriYear: note.hijriYear,
        hijriMonth: note.hijriMonth,
        hijriDay: note.hijriDay,
        title: note.title,
        details: note.details || '',
        icon: note.icon || 'pin',
        createdAt: note.createdAt,
        updatedAt: now,
      });
    }
    await batch.commit();
  }
}

/**
 * Delete many notes from Cloud Firestore in batched commits
 */
export async function deleteNotesFromCloud(userId: string, noteIds: string[]): Promise<void> {
  for (let i = 0; i < noteIds.length; i += 450) {
    const batch = writeBatch(db);
    for (const id of noteIds.slice(i, i + 450)) {
      batch.delete(doc(db, 'hijri_users', userId, 'notes', id));
    }
    await batch.commit();
  }
}
