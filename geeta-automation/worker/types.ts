export interface Shlok {
  id: string;
  chapter: number;
  verse: number;
  sanskrit: string;
  transliteration: string;
  translation: string;
  interpretation: string;
  tags: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
}

export type ScheduleStatus = 'pending' | 'processing' | 'posted' | 'ready_for_manual' | 'failed';
export type SlotLabel = 'morning' | 'afternoon' | 'night';
export type LogLevel = 'info' | 'warn' | 'error' | 'success';

export interface ScheduleEntry {
  id: string;
  date_iso: string;
  slot_label: SlotLabel;
  shlok_ref: string;
  script_text: string;
  caption: string;
  hashtags_csv: string;
  tts_path: string;
  video_path: string;
  ig_post_url: string;
  status: ScheduleStatus;
  attempts: number;
  last_error: string;
  created_at: string;
}

export interface SystemStatus {
  system_status: 'running' | 'paused' | 'error';
  next_run_iso: string;
  automation_on: boolean;
}

export interface LogEntry {
  timestamp_iso: string;
  level: LogLevel;
  message: string;
  meta_json: string;
}

export interface AnalyticsEntry {
  schedule_id: string;
  fetched_at: string;
  views: number;
  likes: number;
  comments: number;
  retention_pct: number;
}

export interface ConfigEntry {
  key: string;
  value: string;
}

export interface ContentGenerationResult {
  shlok: Shlok;
  script: string;
  caption: string;
  hashtags: string[];
}

export interface TTSResult {
  audioPath: string;
  duration: number;
}

export interface VideoResult {
  videoPath: string;
  thumbnailPath?: string;
}

export interface InstagramPostResult {
  postUrl: string;
  postId: string;
}

export interface EngagementMetrics {
  views: number;
  likes: number;
  comments: number;
  shares?: number;
  saves?: number;
  reach?: number;
}

export interface LearningInsights {
  bestSlot: SlotLabel;
  bestTags: string[];
  avgEngagement: number;
  recommendations: string[];
}

export interface WorkerConfig {
  googleCredentialsPath: string;
  googleSheetId: string;
  googleDriveFolderId: string;
  instagramAccessToken?: string;
  instagramBusinessAccountId?: string;
  pollIntervalMinutes: number;
  maxRetries: number;
  dryRun: boolean;
  ttsEngine: string;
  ttsLanguage: string;
  ttsSlow: boolean;
  videoWidth: number;
  videoHeight: number;
  videoFps: number;
  videoDurationMin: number;
  videoDurationMax: number;
  timezone: string;
}
