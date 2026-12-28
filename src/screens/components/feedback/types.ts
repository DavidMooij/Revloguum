export type FeedbackVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  titleKey?: string;
  title?: string;
  params?: Record<string, string | number>;
  variant?: FeedbackVariant;
  icon?: string;
  duration?: number;
}

export interface ToastItem extends Required<Pick<ToastOptions, 'variant' | 'duration'>> {
  id: string;
  title: string;
  icon: string;
}

type CelebrationVariant = 'milestone' | 'streak' | 'success';

export interface CelebrationOptions {
  titleKey?: string;
  title?: string;
  subtitleKey?: string;
  subtitle?: string;
  params?: Record<string, string | number>;
  icon?: string;
  variant?: CelebrationVariant;
  autoDismissMs?: number | null;
}

export interface CelebrationState {
  title: string;
  subtitle?: string;
  icon: string;
  variant: CelebrationVariant;
  autoDismissMs: number | null;
}
