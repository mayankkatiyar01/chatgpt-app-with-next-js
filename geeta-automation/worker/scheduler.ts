import { v4 as uuidv4 } from 'uuid';
import { SheetsClient } from './sheets-client';
import { DriveClient } from './drive-client';
import { InstagramClient } from './instagram-client';
import { ContentGenerator } from './content-generator';
import { TTSEngine } from './tts-engine';
import { VideoGenerator } from './video-generator';
import { AnalyticsEngine } from './analytics';
import { ScheduleEntry, WorkerConfig } from './types';
import * as path from 'path';

export class Scheduler {
  private sheetsClient: SheetsClient;
  private driveClient: DriveClient;
  private instagramClient: InstagramClient;
  private contentGenerator: ContentGenerator;
  private ttsEngine: TTSEngine;
  private videoGenerator: VideoGenerator;
  private analyticsEngine: AnalyticsEngine;
  private config: WorkerConfig;

  constructor(config: WorkerConfig) {
    this.config = config;
    
    this.sheetsClient = new SheetsClient(
      config.googleCredentialsPath,
      config.googleSheetId
    );
    
    this.driveClient = new DriveClient(
      config.googleCredentialsPath,
      config.googleDriveFolderId
    );
    
    this.instagramClient = new InstagramClient(
      config.instagramAccessToken,
      config.instagramBusinessAccountId
    );
    
    this.contentGenerator = new ContentGenerator();
    
    this.ttsEngine = new TTSEngine(
      path.join(__dirname, '../output'),
      config.ttsLanguage,
      config.ttsSlow
    );
    
    this.videoGenerator = new VideoGenerator(
      path.join(__dirname, '../output'),
      config.videoWidth,
      config.videoHeight,
      config.videoFps
    );
    
    this.analyticsEngine = new AnalyticsEngine(
      this.sheetsClient,
      this.instagramClient
    );
  }

  async initialize(): Promise<void> {
    await this.sheetsClient.addLog('info', 'Initializing scheduler...');
    
    try {
      await this.sheetsClient.initializeSheets();
      await this.driveClient.ensureFolderExists();
      
      if (this.instagramClient.isConfigured()) {
        const connected = await this.instagramClient.testConnection();
        if (connected) {
          const accountInfo = await this.instagramClient.getAccountInfo();
          await this.sheetsClient.addLog('success', 'Instagram connected', accountInfo);
        } else {
          await this.sheetsClient.addLog('warn', 'Instagram credentials invalid');
        }
      } else {
        await this.sheetsClient.addLog('warn', 'Instagram not configured - will use manual posting mode');
      }
      
      await this.sheetsClient.addLog('success', 'Scheduler initialized successfully');
    } catch (error: any) {
      await this.sheetsClient.addLog('error', `Initialization failed: ${error.message}`);
      throw error;
    }
  }

  async processSchedule(scheduleId: string): Promise<void> {
    const schedule = await this.sheetsClient.getScheduleById(scheduleId);
    
    if (!schedule) {
      throw new Error(`Schedule ${scheduleId} not found`);
    }

    await this.sheetsClient.addLog('info', `Processing schedule ${scheduleId}`, {
      slot: schedule.slot_label,
      date: schedule.date_iso
    });

    try {
      // Update status to processing
      await this.sheetsClient.updateScheduleEntry(scheduleId, {
        status: 'processing',
        attempts: schedule.attempts + 1
      });

      // Step 1: Generate content if not exists
      if (!schedule.script_text) {
        await this.generateContent(schedule);
      }

      // Step 2: Generate TTS audio
      if (!schedule.tts_path) {
        await this.generateAudio(schedule);
      }

      // Step 3: Generate video
      if (!schedule.video_path) {
        await this.generateVideo(schedule);
      }

      // Step 4: Post to Instagram or mark for manual posting
      if (this.instagramClient.isConfigured() && !this.config.dryRun) {
        await this.postToInstagram(schedule);
      } else {
        await this.markForManualPosting(schedule);
      }

      await this.sheetsClient.addLog('success', `Schedule ${scheduleId} processed successfully`);
    } catch (error: any) {
      await this.handleError(schedule, error);
    }
  }

  private async generateContent(schedule: ScheduleEntry): Promise<void> {
    await this.sheetsClient.addLog('info', 'Generating content...', { scheduleId: schedule.id });

    // Get learning insights for better content
    const insights = await this.analyticsEngine.generateLearningInsights();
    
    const content = this.contentGenerator.generateContent(insights);

    await this.sheetsClient.updateScheduleEntry(schedule.id, {
      shlok_ref: content.shlok.id,
      script_text: content.script,
      caption: content.caption,
      hashtags_csv: content.hashtags.join(',')
    });

    // Update local schedule object
    schedule.shlok_ref = content.shlok.id;
    schedule.script_text = content.script;
    schedule.caption = content.caption;
    schedule.hashtags_csv = content.hashtags.join(',');

    await this.sheetsClient.addLog('success', 'Content generated', {
      scheduleId: schedule.id,
      shlok: content.shlok.id
    });
  }

  private async generateAudio(schedule: ScheduleEntry): Promise<void> {
    await this.sheetsClient.addLog('info', 'Generating audio...', { scheduleId: schedule.id });

    const ttsResult = await this.ttsEngine.generateAudio(schedule.script_text, schedule.id);
    
    // Upload to Drive
    const driveUrl = await this.driveClient.uploadAudio(ttsResult.audioPath, schedule.id);

    await this.sheetsClient.updateScheduleEntry(schedule.id, {
      tts_path: driveUrl
    });

    schedule.tts_path = driveUrl;

    await this.sheetsClient.addLog('success', 'Audio generated and uploaded', {
      scheduleId: schedule.id,
      duration: ttsResult.duration,
      url: driveUrl
    });
  }

  private async generateVideo(schedule: ScheduleEntry): Promise<void> {
    await this.sheetsClient.addLog('info', 'Generating video...', { scheduleId: schedule.id });

    // Get shlok data
    const shloksData = require('../data/shloks.json');
    const shlok = shloksData.find((s: any) => s.id === schedule.shlok_ref);

    if (!shlok) {
      throw new Error(`Shlok ${schedule.shlok_ref} not found`);
    }

    // Download audio from Drive (or use local path)
    // For simplicity, we'll use the local audio path
    const localAudioPath = path.join(__dirname, '../output', `${schedule.id}_audio.mp3`);

    const videoResult = await this.videoGenerator.generateVideo(
      localAudioPath,
      shlok,
      schedule.script_text,
      schedule.id
    );

    // Upload to Drive
    const videoUrl = await this.driveClient.uploadVideo(videoResult.videoPath, schedule.id);

    await this.sheetsClient.updateScheduleEntry(schedule.id, {
      video_path: videoUrl
    });

    schedule.video_path = videoUrl;

    await this.sheetsClient.addLog('success', 'Video generated and uploaded', {
      scheduleId: schedule.id,
      url: videoUrl
    });
  }

  private async postToInstagram(schedule: ScheduleEntry): Promise<void> {
    await this.sheetsClient.addLog('info', 'Posting to Instagram...', { scheduleId: schedule.id });

    const fullCaption = `${schedule.caption}\n\n${schedule.hashtags_csv.split(',').join(' ')}`;

    const result = await this.instagramClient.uploadReel(
      schedule.video_path,
      fullCaption
    );

    await this.sheetsClient.updateScheduleEntry(schedule.id, {
      ig_post_url: result.postUrl,
      status: 'posted'
    });

    // Schedule analytics fetch for 24 hours later
    await this.analyticsEngine.scheduleAnalyticsFetch(schedule.id, result.postId, 24);

    await this.sheetsClient.addLog('success', 'Posted to Instagram', {
      scheduleId: schedule.id,
      postUrl: result.postUrl
    });
  }

  private async markForManualPosting(schedule: ScheduleEntry): Promise<void> {
    await this.sheetsClient.addLog('info', 'Marking for manual posting', { scheduleId: schedule.id });

    const instructions = this.instagramClient.generateManualPostInstructions(
      schedule.video_path,
      `${schedule.caption}\n\n${schedule.hashtags_csv.split(',').join(' ')}`
    );

    await this.sheetsClient.updateScheduleEntry(schedule.id, {
      status: 'ready_for_manual',
      last_error: instructions
    });

    await this.sheetsClient.addLog('info', 'Ready for manual posting', {
      scheduleId: schedule.id,
      videoUrl: schedule.video_path
    });
  }

  private async handleError(schedule: ScheduleEntry, error: Error): Promise<void> {
    const errorMessage = error.message;
    const newAttempts = schedule.attempts + 1;

    await this.sheetsClient.addLog('error', `Error processing schedule: ${errorMessage}`, {
      scheduleId: schedule.id,
      attempts: newAttempts
    });

    if (newAttempts >= this.config.maxRetries) {
      // Max retries reached, mark as failed
      await this.sheetsClient.updateScheduleEntry(schedule.id, {
        status: 'failed',
        last_error: errorMessage,
        attempts: newAttempts
      });

      await this.sheetsClient.addLog('error', `Schedule ${schedule.id} failed after ${newAttempts} attempts`);
    } else {
      // Reset to pending for retry with exponential backoff
      await this.sheetsClient.updateScheduleEntry(schedule.id, {
        status: 'pending',
        last_error: errorMessage,
        attempts: newAttempts
      });

      const backoffMinutes = Math.pow(2, newAttempts) * 5; // 10, 20, 40 minutes
      await this.sheetsClient.addLog('info', `Will retry in ${backoffMinutes} minutes`, {
        scheduleId: schedule.id
      });
    }
  }

  async generateWeekSchedule(): Promise<void> {
    await this.sheetsClient.addLog('info', 'Generating 7-day schedule...');

    try {
      // Get learning insights
      const insights = await this.analyticsEngine.generateLearningInsights();

      // Generate schedule starting from tomorrow
      const startDate = new Date();
      startDate.setDate(startDate.getDate() + 1);
      startDate.setHours(0, 0, 0, 0);

      const weekSchedule = this.contentGenerator.generateWeekSchedule(startDate, insights);

      // Add to sheet
      for (const item of weekSchedule) {
        const scheduleEntry: ScheduleEntry = {
          id: uuidv4(),
          date_iso: item.date.toISOString().split('T')[0],
          slot_label: item.slot,
          shlok_ref: item.content.shlok.id,
          script_text: item.content.script,
          caption: item.content.caption,
          hashtags_csv: item.content.hashtags.join(','),
          tts_path: '',
          video_path: '',
          ig_post_url: '',
          status: 'pending',
          attempts: 0,
          last_error: '',
          created_at: new Date().toISOString()
        };

        await this.sheetsClient.addScheduleEntry(scheduleEntry);
      }

      await this.sheetsClient.addLog('success', `Generated ${weekSchedule.length} schedule entries for next 7 days`);
    } catch (error: any) {
      await this.sheetsClient.addLog('error', `Failed to generate week schedule: ${error.message}`);
      throw error;
    }
  }

  async run(): Promise<void> {
    await this.sheetsClient.addLog('info', 'Scheduler run started');

    try {
      // Check system status
      const status = await this.sheetsClient.getSystemStatus();
      
      if (!status.automation_on) {
        await this.sheetsClient.addLog('info', 'Automation is paused');
        return;
      }

      // Process pending analytics fetches
      await this.analyticsEngine.processPendingAnalyticsFetches();

      // Get pending schedules
      const pendingSchedules = await this.sheetsClient.getPendingSchedules();

      if (pendingSchedules.length === 0) {
        await this.sheetsClient.addLog('info', 'No pending schedules to process');
        return;
      }

      await this.sheetsClient.addLog('info', `Found ${pendingSchedules.length} pending schedules`);

      // Process each schedule
      for (const schedule of pendingSchedules) {
        await this.processSchedule(schedule.id);
        
        // Add delay between processing to avoid rate limits
        await new Promise(resolve => setTimeout(resolve, 5000));
      }

      // Update next run time
      const nextRun = new Date();
      nextRun.setMinutes(nextRun.getMinutes() + this.config.pollIntervalMinutes);
      
      await this.sheetsClient.updateSystemStatus({
        next_run_iso: nextRun.toISOString()
      });

      await this.sheetsClient.addLog('success', 'Scheduler run completed');
    } catch (error: any) {
      await this.sheetsClient.addLog('error', `Scheduler run failed: ${error.message}`);
      throw error;
    }
  }
}
