import { google, drive_v3 } from 'googleapis';
import * as fs from 'fs';
import * as path from 'path';

export class DriveClient {
  private drive: drive_v3.Drive;
  private folderId: string;

  constructor(credentialsPath: string, folderId: string) {
    const auth = new google.auth.GoogleAuth({
      keyFile: credentialsPath,
      scopes: ['https://www.googleapis.com/auth/drive.file'],
    });
    
    this.drive = google.drive({ version: 'v3', auth });
    this.folderId = folderId;
  }

  async uploadFile(localPath: string, fileName: string, mimeType: string): Promise<string> {
    try {
      const fileMetadata = {
        name: fileName,
        parents: [this.folderId]
      };

      const media = {
        mimeType,
        body: fs.createReadStream(localPath)
      };

      const response = await this.drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: 'id, webViewLink, webContentLink'
      });

      const fileId = response.data.id!;
      
      // Make file publicly accessible
      await this.drive.permissions.create({
        fileId,
        requestBody: {
          role: 'reader',
          type: 'anyone'
        }
      });

      // Return direct download link
      return `https://drive.google.com/uc?export=download&id=${fileId}`;
    } catch (error) {
      throw new Error(`Failed to upload file to Drive: ${error}`);
    }
  }

  async uploadAudio(localPath: string, scheduleId: string): Promise<string> {
    const fileName = `${scheduleId}_audio_${Date.now()}.mp3`;
    return this.uploadFile(localPath, fileName, 'audio/mpeg');
  }

  async uploadVideo(localPath: string, scheduleId: string): Promise<string> {
    const fileName = `${scheduleId}_video_${Date.now()}.mp4`;
    return this.uploadFile(localPath, fileName, 'video/mp4');
  }

  async uploadThumbnail(localPath: string, scheduleId: string): Promise<string> {
    const fileName = `${scheduleId}_thumb_${Date.now()}.jpg`;
    return this.uploadFile(localPath, fileName, 'image/jpeg');
  }

  async deleteFile(fileUrl: string): Promise<void> {
    try {
      // Extract file ID from URL
      const match = fileUrl.match(/id=([^&]+)/);
      if (!match) return;
      
      const fileId = match[1];
      await this.drive.files.delete({ fileId });
    } catch (error) {
      console.error(`Failed to delete file: ${error}`);
    }
  }

  async ensureFolderExists(): Promise<void> {
    try {
      await this.drive.files.get({
        fileId: this.folderId,
        fields: 'id, name'
      });
    } catch (error) {
      throw new Error(`Drive folder ${this.folderId} not found or not accessible`);
    }
  }
}
