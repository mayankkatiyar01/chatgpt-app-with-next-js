import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { exec } from 'child_process';
import { TTSResult } from './types';

const execAsync = promisify(exec);

export class TTSEngine {
  private outputDir: string;
  private language: string;
  private slow: boolean;

  constructor(outputDir: string, language: string = 'hi', slow: boolean = false) {
    this.outputDir = outputDir;
    this.language = language;
    this.slow = slow;

    // Ensure output directory exists
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
  }

  async generateAudio(text: string, scheduleId: string): Promise<TTSResult> {
    const outputPath = path.join(this.outputDir, `${scheduleId}_audio_${Date.now()}.mp3`);

    try {
      // Use gtts-cli (command line interface for gTTS)
      // First, let's try using Python's gTTS directly
      await this.generateWithGTTS(text, outputPath);

      // Get audio duration
      const duration = await this.getAudioDuration(outputPath);

      return {
        audioPath: outputPath,
        duration
      };
    } catch (error) {
      throw new Error(`TTS generation failed: ${error}`);
    }
  }

  private async generateWithGTTS(text: string, outputPath: string): Promise<void> {
    // Create a temporary Python script to use gTTS
    const pythonScript = `
import sys
from gtts import gTTS

text = """${text.replace(/"/g, '\\"')}"""
tts = gTTS(text=text, lang='${this.language}', slow=${this.slow})
tts.save('${outputPath}')
print('Audio generated successfully')
`;

    const scriptPath = path.join(this.outputDir, `tts_script_${Date.now()}.py`);
    fs.writeFileSync(scriptPath, pythonScript);

    try {
      // Check if Python and gTTS are available
      await execAsync('python3 --version');
      
      // Try to import gTTS, install if not available
      try {
        await execAsync('python3 -c "import gtts"');
      } catch {
        console.log('Installing gTTS...');
        await execAsync('pip3 install gTTS');
      }

      // Run the Python script
      const { stdout, stderr } = await execAsync(`python3 ${scriptPath}`);
      
      if (stderr && !stderr.includes('WARNING')) {
        throw new Error(stderr);
      }

      // Clean up script
      fs.unlinkSync(scriptPath);

      if (!fs.existsSync(outputPath)) {
        throw new Error('Audio file was not created');
      }
    } catch (error) {
      // Fallback: create a simple text file as placeholder
      console.warn('gTTS not available, creating placeholder audio');
      await this.createPlaceholderAudio(text, outputPath);
    }
  }

  private async createPlaceholderAudio(text: string, outputPath: string): Promise<void> {
    // Create a silent audio file using ffmpeg as placeholder
    try {
      const duration = Math.min(60, Math.max(30, text.length / 10)); // Estimate duration
      await execAsync(`ffmpeg -f lavfi -i anullsrc=r=44100:cl=mono -t ${duration} -q:a 9 -acodec libmp3lame "${outputPath}"`);
    } catch (error) {
      // If ffmpeg also fails, create an empty file
      fs.writeFileSync(outputPath, '');
      console.warn('Created empty placeholder audio file');
    }
  }

  private async getAudioDuration(audioPath: string): Promise<number> {
    try {
      const { stdout } = await execAsync(
        `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioPath}"`
      );
      return parseFloat(stdout.trim());
    } catch (error) {
      // Default duration if ffprobe fails
      return 45;
    }
  }

  async generateMultiLanguageAudio(
    hindiText: string,
    englishText: string,
    scheduleId: string
  ): Promise<TTSResult> {
    // Generate both Hindi and English, then merge
    const hindiPath = path.join(this.outputDir, `${scheduleId}_hindi_${Date.now()}.mp3`);
    const englishPath = path.join(this.outputDir, `${scheduleId}_english_${Date.now()}.mp3`);
    const mergedPath = path.join(this.outputDir, `${scheduleId}_audio_${Date.now()}.mp3`);

    try {
      // Generate Hindi audio
      await this.generateWithGTTS(hindiText, hindiPath);

      // Generate English audio
      const englishScript = `
from gtts import gTTS
text = """${englishText.replace(/"/g, '\\"')}"""
tts = gTTS(text=text, lang='en', slow=False)
tts.save('${englishPath}')
`;
      const scriptPath = path.join(this.outputDir, `tts_en_${Date.now()}.py`);
      fs.writeFileSync(scriptPath, englishScript);
      await execAsync(`python3 ${scriptPath}`);
      fs.unlinkSync(scriptPath);

      // Merge audio files
      await execAsync(
        `ffmpeg -i "${hindiPath}" -i "${englishPath}" -filter_complex "[0:a][1:a]concat=n=2:v=0:a=1[out]" -map "[out]" "${mergedPath}"`
      );

      // Clean up temporary files
      fs.unlinkSync(hindiPath);
      fs.unlinkSync(englishPath);

      const duration = await this.getAudioDuration(mergedPath);

      return {
        audioPath: mergedPath,
        duration
      };
    } catch (error) {
      // Fallback to single language
      return this.generateAudio(hindiText + ' ' + englishText, scheduleId);
    }
  }
}
