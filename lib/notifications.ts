import { Platform } from 'react-native';
import {
  isProjectLongInterruptionEligible,
} from './project-roadmap-extensions';
import type { ProjectWithOptionalActivity } from './project-recommendation';
import type { UserSettings } from './user-settings';

export type ContextualNotificationKind =
  | 'long_interruption_reprise'
  | 'contextual_nudge';

export interface ContextualNotificationCandidate {
  kind: ContextualNotificationKind;
  projectId: string;
  title: string;
  body: string;
}

export interface NotificationDispatchResult {
  dispatched: boolean;
  reason:
    | 'sent'
    | 'disabled_by_user'
    | 'check_in_excluded'
    | 'cooldown_active'
    | 'permission_denied'
    | 'platform_unsupported';
}

export interface NotificationPlatformBridge {
  platform: 'ios' | 'android' | 'web';
  requestPermission: () => Promise<boolean>;
  presentNotification: (title: string, body: string) => Promise<void>;
}

export const CONTEXTUAL_NOTIFICATION_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const lastDispatchedByKey = new Map<string, number>();

export function clearNotificationDispatchHistory(): void {
  lastDispatchedByKey.clear();
}

export function buildLongInterruptionNotifications(
  projects: ProjectWithOptionalActivity[],
  now: Date = new Date(),
): ContextualNotificationCandidate[] {
  return projects
    .filter((project) => isProjectLongInterruptionEligible(project, now))
    .map((project) => ({
      kind: 'long_interruption_reprise',
      projectId: project.id,
      title: `Reprendre en douceur : ${project.title}`,
      body: 'Votre projet vous attend quand vous le souhaitez, avec une toute petite action de reprise.',
    }));
}

function defaultBridge(): NotificationPlatformBridge {
  const os =
    Platform.OS === 'ios'
      ? 'ios'
      : Platform.OS === 'android'
        ? 'android'
        : 'web';

  return {
    platform: os,
    requestPermission: async () => {
      if (os === 'web') {
        const g = globalThis as {
          Notification?: {
            permission?: string;
            requestPermission?: () => Promise<string>;
          };
        };
        if (!g.Notification) return false;
        if (g.Notification.permission === 'granted') return true;
        if (g.Notification.permission === 'denied') return false;
        if (typeof g.Notification.requestPermission === 'function') {
          const result = await g.Notification.requestPermission();
          return result === 'granted';
        }
        return false;
      }
      return true;
    },
    presentNotification: async (title, body) => {
      if (os === 'web') {
        const g = globalThis as {
          Notification?: new (t: string, opts?: { body?: string }) => unknown;
        };
        if (typeof g.Notification === 'function') {
          new g.Notification(title, { body });
        }
      }
    },
  };
}

/**
 * #29 / #60: Evaluates and sends at most one non-nagging contextual notification.
 * Strictly forbids system check-in reminder notifications in V1 (`#60`).
 */
export async function dispatchContextualNotification(
  candidate: ContextualNotificationCandidate | { kind: string; projectId?: string; title?: string; body?: string },
  settings: Pick<UserSettings, 'user_id' | 'contextual_notifications_enabled'>,
  options?: {
    now?: number;
    bridge?: NotificationPlatformBridge;
  },
): Promise<NotificationDispatchResult> {
  if (candidate.kind === 'check_in_reminder' || candidate.kind === 'check_in') {
    return { dispatched: false, reason: 'check_in_excluded' };
  }
  if (!settings.contextual_notifications_enabled) {
    return { dispatched: false, reason: 'disabled_by_user' };
  }

  const now = options?.now ?? Date.now();
  const dedupeKey = `${settings.user_id}:${candidate.kind}:${candidate.projectId ?? 'global'}`;
  const lastAt = lastDispatchedByKey.get(dedupeKey);
  if (
    lastAt !== undefined &&
    now - lastAt < CONTEXTUAL_NOTIFICATION_COOLDOWN_MS
  ) {
    return { dispatched: false, reason: 'cooldown_active' };
  }

  const bridge = options?.bridge ?? defaultBridge();
  try {
    const allowed = await bridge.requestPermission();
    if (!allowed) {
      return { dispatched: false, reason: 'permission_denied' };
    }
    await bridge.presentNotification(
      candidate.title ?? 'Focus80',
      candidate.body ?? '',
    );
    lastDispatchedByKey.set(dedupeKey, now);
    return { dispatched: true, reason: 'sent' };
  } catch {
    return { dispatched: false, reason: 'platform_unsupported' };
  }
}
