import * as fs from 'fs';
import * as path from 'path';
import * as ffmpeg from 'fluent-ffmpeg';
import { createCanvas, loadImage, registerFont } from 'canvas';
import { VideoResult, Shlok } from './types';

// Set ffmpeg path
const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
ffmpeg.setFfmpegPath(ffmpegPath);

export class VideoGenerator {
  private outputDir: string;
  private width: number;
  private height: number;
  private fps: number;

  constructor(
    outputDir: string,
    width: number = 1080,
    height: number = 1920,
    fps: number = 30
  ) {
    this.outputDir = outputDir;
    this.width = width;
    this.height = height;
    this.fps = fps;

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
  }

  async generateVideo(
    audioPath: string,
    shlok: Shlok,
    script: string,
    scheduleId: string
  ): Promise<VideoResult> {
    const videoPath = path.join(this.outputDir, `${scheduleId}_video_${Date.now()}.mp4`);
    const thumbnailPath = path.join(this.outputDir, `${scheduleId}_thumb_${Date.now()}.jpg`);

    try {
      // Generate background images with text
      const frames = await this.generateFrames(shlok, script, scheduleId);

      // Create video from frames and audio
      await this.createVideoFromFrames(frames, audioPath, videoPath);

      // Generate thumbnail
      await this.generateThumbnail(shlok, thumbnailPath);

      // Clean up frame images
      frames.forEach(frame => {
        if (fs.existsSync(frame)) {
          fs.unlinkSync(frame);
        }
      });

      return {
        videoPath,
        thumbnailPath
      };
    } catch (error) {
      throw new Error(`Video generation failed: ${error}`);
    }
  }

  private async generateFrames(shlok: Shlok, script: string, scheduleId: string): Promise<string[]> {
    const frames: string[] = [];

    // Frame 1: Hook/Title
    const frame1 = await this.createTextFrame(
      'Bhagavad Gita Wisdom',
      `Chapter ${shlok.chapter}, Verse ${shlok.verse}`,
      '#FF6B35',
      scheduleId,
      1
    );
    frames.push(frame1);

    // Frame 2: Sanskrit text
    const frame2 = await this.createTextFrame(
      shlok.sanskrit,
      '',
      '#4ECDC4',
      scheduleId,
      2
    );
    frames.push(frame2);

    // Frame 3: Interpretation
    const frame3 = await this.createTextFrame(
      shlok.interpretation,
      '',
      '#95E1D3',
      scheduleId,
      3
    );
    frames.push(frame3);

    // Frame 4: Call to action
    const frame4 = await this.createTextFrame(
      'Follow for Daily Wisdom',
      '🙏 @geetareels',
      '#F38181',
      scheduleId,
      4
    );
    frames.push(frame4);

    return frames;
  }

  private async createTextFrame(
    mainText: string,
    subText: string,
    bgColor: string,
    scheduleId: string,
    frameNum: number
  ): Promise<string> {
    const canvas = createCanvas(this.width, this.height);
    const ctx = canvas.getContext('2d');

    // Background gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, this.height);
    gradient.addColorStop(0, bgColor);
    gradient.addColorStop(1, this.darkenColor(bgColor, 30));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.width, this.height);

    // Add decorative elements
    this.addDecorativeElements(ctx);

    // Main text
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Word wrap for main text
    const maxWidth = this.width - 120;
    const lines = this.wrapText(ctx, mainText, maxWidth, 60);
    
    ctx.font = 'bold 60px Arial';
    const lineHeight = 80;
    const startY = this.height / 2 - (lines.length * lineHeight) / 2;

    lines.forEach((line, i) => {
      ctx.fillText(line, this.width / 2, startY + i * lineHeight);
    });

    // Sub text
    if (subText) {
      ctx.font = '40px Arial';
      ctx.fillStyle = '#FFFFFFCC';
      ctx.fillText(subText, this.width / 2, this.height - 200);
    }

    // Save frame
    const framePath = path.join(this.outputDir, `${scheduleId}_frame_${frameNum}_${Date.now()}.jpg`);
    const buffer = canvas.toBuffer('image/jpeg', { quality: 0.95 });
    fs.writeFileSync(framePath, buffer);

    return framePath;
  }

  private wrapText(ctx: any, text: string, maxWidth: number, fontSize: number): string[] {
    ctx.font = `bold ${fontSize}px Arial`;
    const words = text.split(' ');
    const lines: string[] = [];
    let currentLine = '';

    words.forEach(word => {
      const testLine = currentLine + (currentLine ? ' ' : '') + word;
      const metrics = ctx.measureText(testLine);
      
      if (metrics.width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    });

    if (currentLine) {
      lines.push(currentLine);
    }

    return lines;
  }

  private addDecorativeElements(ctx: any): void {
    // Add some decorative circles/patterns
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = '#FFFFFF';
    
    // Top right circle
    ctx.beginPath();
    ctx.arc(this.width - 100, 100, 150, 0, Math.PI * 2);
    ctx.fill();

    // Bottom left circle
    ctx.beginPath();
    ctx.arc(100, this.height - 100, 200, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1.0;
  }

  private darkenColor(color: string, percent: number): string {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = (num >> 16) - amt;
    const G = (num >> 8 & 0x00FF) - amt;
    const B = (num & 0x0000FF) - amt;
    return '#' + (
      0x1000000 +
      (R < 255 ? (R < 1 ? 0 : R) : 255) * 0x10000 +
      (G < 255 ? (G < 1 ? 0 : G) : 255) * 0x100 +
      (B < 255 ? (B < 1 ? 0 : B) : 255)
    ).toString(16).slice(1);
  }

  private async createVideoFromFrames(
    frames: string[],
    audioPath: string,
    outputPath: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      // Calculate duration per frame based on audio
      const frameDuration = 2; // seconds per frame

      // Create concat file for ffmpeg
      const concatFile = path.join(this.outputDir, `concat_${Date.now()}.txt`);
      const concatContent = frames.map(frame => `file '${frame}'\nduration ${frameDuration}`).join('\n');
      fs.writeFileSync(concatFile, concatContent);

      ffmpeg()
        .input(concatFile)
        .inputOptions(['-f concat', '-safe 0'])
        .input(audioPath)
        .outputOptions([
          '-c:v libx264',
          '-pix_fmt yuv420p',
          '-c:a aac',
          '-shortest',
          '-movflags +faststart'
        ])
        .output(outputPath)
        .on('end', () => {
          fs.unlinkSync(concatFile);
          resolve();
        })
        .on('error', (err) => {
          if (fs.existsSync(concatFile)) {
            fs.unlinkSync(concatFile);
          }
          reject(err);
        })
        .run();
    });
  }

  private async generateThumbnail(shlok: Shlok, outputPath: string): Promise<void> {
    const canvas = createCanvas(this.width, this.height);
    const ctx = canvas.getContext('2d');

    // Background
    const gradient = ctx.createLinearGradient(0, 0, 0, this.height);
    gradient.addColorStop(0, '#FF6B35');
    gradient.addColorStop(1, '#F38181');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.width, this.height);

    // Add decorative elements
    this.addDecorativeElements(ctx);

    // Title
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = 'bold 80px Arial';
    ctx.fillText('Bhagavad Gita', this.width / 2, 300);

    // Chapter and verse
    ctx.font = 'bold 60px Arial';
    ctx.fillText(`Chapter ${shlok.chapter}, Verse ${shlok.verse}`, this.width / 2, 400);

    // Main interpretation (wrapped)
    ctx.font = 'bold 50px Arial';
    const lines = this.wrapText(ctx, shlok.interpretation, this.width - 120, 50);
    const startY = this.height / 2 - (lines.length * 70) / 2;
    
    lines.forEach((line, i) => {
      ctx.fillText(line, this.width / 2, startY + i * 70);
    });

    // Save thumbnail
    const buffer = canvas.toBuffer('image/jpeg', { quality: 0.95 });
    fs.writeFileSync(outputPath, buffer);
  }
}
