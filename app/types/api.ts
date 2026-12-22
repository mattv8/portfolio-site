import type { RunningActivityListItem } from '@/types/running';

export interface ApiSuccess<T> { success: true; data: T }
export interface ApiFailure { success: false; error: string }
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface RunningActivityListResponse {
  success: true;
  data: RunningActivityListItem[];
  nextCursor: string | null;
  hasMore: boolean;
  lastCacheDate: string;
}

export interface HealthLiveResponse { status: 'ok'; release: string }
export interface HealthReadyResponse { status: 'ready'; release: string; archiveCount: number; influxConfigured: boolean }
export interface HealthNotReadyResponse { status: 'not_ready'; release: string; error: string }
