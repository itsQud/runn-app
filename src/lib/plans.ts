// Training plan catalog: types mirroring server/plans.ts, and the labels the screens share.
import { t } from '../i18n/i18n';

export const SESSION_TYPES = ['easy', 'long', 'tempo', 'intervals', 'sprints', 'hills', 'strides'] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export interface SessionRule {
  priority: 'key' | 'optional';
  ifMissed: 'move' | 'skip';
}

export interface PlanStyle {
  name: string;
  pitch: string;
  description: string;
  tags: string[];
  mix: Record<SessionType, number>;
  lengths: Record<SessionType, [number, number]>;
  intensity: number;
  easySharePct: number;
  rhythm: 'steady' | 'polarized';
  maxHardInRow: number;
  restDays: 'fixed' | 'flexible';
  progression: 'steady' | 'step' | 'flat';
  recoveryEvery: number;
  taperWeeks: number;
  rules: Record<SessionType, SessionRule>;
  allowHardBackToBack: boolean;
  /** The long run: hard limits. */
  longRun: {
    sharePct: number; // at most this share of the week's distance
    overLongestPct: number; // at most this much longer than the longest recent run
    maxKm: number;
  };
  /** Where the paces come from, and how much slower than marathon pace easy and long runs are. */
  pace: {
    source: 'form' | 'goal';
    easySlowerS: number; // seconds per km
    longSlowerS: number;
  };
  signature: string[];
  aiNotes: string;
}

export type PlanStatus = 'draft' | 'pending' | 'approved' | 'rejected';

export interface Plan {
  id: string;
  authorId: string;
  authorName: string | null;
  status: PlanStatus;
  style: PlanStyle;
  live: PlanStyle | null;
  version: number;
  liveVersion: number | null;
  hidden: boolean;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
}

export interface RatingSummary {
  average: number | null;
  count: number;
  byLevel: { level: string; average: number; count: number }[];
}

export interface CatalogPlan {
  id: string;
  authorName: string | null;
  style: PlanStyle;
  version: number | null;
  rating: RatingSummary;
  fitsGoal: boolean;
  myRating: number | null;
}

export interface Catalog {
  plans: CatalogPlan[];
  /** Runn's own default plan, for its page in the catalog. */
  balanced: PlanStyle;
  currentPlanId: string | null;
  canRate: boolean;
  rateAfterDays: number;
  hasGoal: boolean;
}

export interface PreviewWorkout {
  date: string;
  kind: 'easy' | 'long' | 'tempo' | 'intervals' | 'recovery' | 'race' | 'rest';
  title: string;
  distanceM?: number;
  paceSPerKm?: number;
  notes?: string;
}

export interface Preview {
  from: string;
  to: string;
  weeks: { weekStart: string; focus: string; targetKm: number }[];
  workouts: PreviewWorkout[];
  message: string;
}

export const sessionLabel = (k: SessionType): string =>
  ({
    easy: t('Easy / recovery'),
    long: t('Long run'),
    tempo: t('Tempo'),
    intervals: t('Intervals'),
    sprints: t('Sprints'),
    hills: t('Hills'),
    strides: t('Strides'),
  })[k];

export const statusLabel = (s: PlanStatus): string =>
  ({ draft: t('Draft'), pending: t('Waiting for review'), approved: t('Approved'), rejected: t('Changes requested') })[s];

export const levelLabel = (l: string): string =>
  ({ beginner: t('Beginner'), recreational: t('Recreational'), intermediate: t('Intermediate'), advanced: t('Advanced') })[l] ?? l;

export const mixTotal = (s: PlanStyle) => SESSION_TYPES.reduce((sum, k) => sum + s.mix[k], 0);
