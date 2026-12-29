import { INITIAL_USERS } from '../data/seedData';
import { UserProfile, UserRole } from '../types/railway';

const SESSION_KEY = 'smartrail_session_v2_in';
const USERS_KEY = 'smartrail_users_v2_in';

// Signed server Bearer token kept ONLY in JS memory (never stored in localStorage)
let inMemoryServerToken: string | null = null;
let inMemoryTokenUserId: string | null = null;
let inFlightTokenPromise: Promise<string | null> | null = null;
let inFlightTokenUserId: string | null = null;

function getStoredUsers(): UserProfile[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return INITIAL_USERS;
    return JSON.parse(raw) as UserProfile[];
  } catch {
    return INITIAL_USERS;
  }
}

function saveUsers(users: UserProfile[]): void {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Auth service prepared for Firebase Authentication integration in Stage 2.
 * Exchanges the active profile for a server-verified HMAC Bearer token held in memory.
 */
export const authService = {
  getSession(): UserProfile | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  },

  getServerToken(): string | null {
    return inMemoryServerToken;
  },

  async ensureServerToken(user: UserProfile | null): Promise<string | null> {
    if (!user) {
      inMemoryServerToken = null;
      inMemoryTokenUserId = null;
      inFlightTokenPromise = null;
      inFlightTokenUserId = null;
      return null;
    }
    if (inMemoryServerToken && inMemoryTokenUserId === user.id) {
      return inMemoryServerToken;
    }
    if (inFlightTokenPromise && inFlightTokenUserId === user.id) {
      return inFlightTokenPromise;
    }
    inFlightTokenUserId = user.id;
    inFlightTokenPromise = (async () => {
      try {
        const response = await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: user.id,
            email: user.email,
            fullName: user.fullName,
          }),
        });
        if (!response.ok) return null;
        const data = await response.json();
        if (typeof data?.token === 'string') {
          inMemoryServerToken = data.token;
          inMemoryTokenUserId = user.id;
          return inMemoryServerToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        if (inFlightTokenUserId === user.id) {
          inFlightTokenPromise = null;
          inFlightTokenUserId = null;
        }
      }
    })();
    return inFlightTokenPromise;
  },

  signIn(email: string, _password: string, roleHint?: UserRole): UserProfile {
    const users = getStoredUsers();
    const normalizedEmail = email.trim().toLowerCase();
    const existing = users.find((u) => u.email.toLowerCase() === normalizedEmail);

    const sessionUser: UserProfile = existing
      ? existing
      : {
          id: `usr-${Date.now()}`,
          fullName: normalizedEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (ch) => ch.toUpperCase()),
          email: normalizedEmail,
          role: roleHint || 'passenger',
          memberSince: new Date().toISOString().slice(0, 10),
          preferredClass: '3A',
        };

    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
    } catch {
      // Ignore storage quota issues
    }
    inMemoryServerToken = null;
    inMemoryTokenUserId = null;
    void this.ensureServerToken(sessionUser);
    return sessionUser;
  },

  register(input: {
    fullName: string;
    email: string;
    password: string;
    role?: UserRole;
  }): { user?: UserProfile; error?: string } {
    const users = getStoredUsers();
    const normalizedEmail = input.email.trim().toLowerCase();
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return { error: 'An account with this email already exists. Please sign in.' };
    }

    const newUser: UserProfile = {
      id: `usr-${Date.now()}`,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      role: input.role || 'passenger',
      memberSince: new Date().toISOString().slice(0, 10),
      preferredClass: 'SL',
    };

    saveUsers([...users, newUser]);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(newUser));
    } catch {
      // Ignore storage quota issues
    }
    inMemoryServerToken = null;
    inMemoryTokenUserId = null;
    void this.ensureServerToken(newUser);
    return { user: newUser };
  },

  signOut(): void {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
    inMemoryServerToken = null;
    inMemoryTokenUserId = null;
  },

  getDemoPassenger(): UserProfile {
    return INITIAL_USERS[0];
  },

  getDemoAdmin(): UserProfile {
    return INITIAL_USERS[3];
  },
};
