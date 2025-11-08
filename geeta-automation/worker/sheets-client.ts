import { google, sheets_v4 } from 'googleapis';
import { ScheduleEntry, SystemStatus, LogEntry, AnalyticsEntry, ConfigEntry, LogLevel } from './types';

export class SheetsClient {
  private sheets: sheets_v4.Sheets;
  private spreadsheetId: string;

  constructor(credentialsPath: string, spreadsheetId: string) {
    const auth = new google.auth.GoogleAuth({
      keyFile: credentialsPath,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    
    this.sheets = google.sheets({ version: 'v4', auth });
    this.spreadsheetId = spreadsheetId;
  }

  async initializeSheets(): Promise<void> {
    try {
      // Check if sheets exist, create if not
      const spreadsheet = await this.sheets.spreadsheets.get({
        spreadsheetId: this.spreadsheetId,
      });

      const sheetNames = spreadsheet.data.sheets?.map(s => s.properties?.title) || [];
      
      const requiredSheets = ['status', 'schedule', 'logs', 'analytics', 'config'];
      
      for (const sheetName of requiredSheets) {
        if (!sheetNames.includes(sheetName)) {
          await this.createSheet(sheetName);
        }
      }

      // Initialize headers
      await this.initializeHeaders();
      
      // Initialize default status if empty
      await this.initializeDefaultStatus();
      
    } catch (error) {
      throw new Error(`Failed to initialize sheets: ${error}`);
    }
  }

  private async createSheet(title: string): Promise<void> {
    await this.sheets.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: [{
          addSheet: {
            properties: { title }
          }
        }]
      }
    });
  }

  private async initializeHeaders(): Promise<void> {
    const headers = {
      status: ['system_status', 'next_run_iso', 'automation_on'],
      schedule: ['id', 'date_iso', 'slot_label', 'shlok_ref', 'script_text', 'caption', 'hashtags_csv', 'tts_path', 'video_path', 'ig_post_url', 'status', 'attempts', 'last_error', 'created_at'],
      logs: ['timestamp_iso', 'level', 'message', 'meta_json'],
      analytics: ['schedule_id', 'fetched_at', 'views', 'likes', 'comments', 'retention_pct'],
      config: ['key', 'value']
    };

    for (const [sheetName, headerRow] of Object.entries(headers)) {
      const range = `${sheetName}!A1:${String.fromCharCode(64 + headerRow.length)}1`;
      
      // Check if headers exist
      const existing = await this.sheets.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range,
      });

      if (!existing.data.values || existing.data.values.length === 0) {
        await this.sheets.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range,
          valueInputOption: 'RAW',
          requestBody: {
            values: [headerRow]
          }
        });
      }
    }
  }

  private async initializeDefaultStatus(): Promise<void> {
    const statusData = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'status!A2:C2',
    });

    if (!statusData.data.values || statusData.data.values.length === 0) {
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: 'status!A2:C2',
        valueInputOption: 'RAW',
        requestBody: {
          values: [['running', new Date().toISOString(), 'true']]
        }
      });
    }
  }

  async getSystemStatus(): Promise<SystemStatus> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'status!A2:C2',
    });

    const row = response.data.values?.[0];
    if (!row) {
      return {
        system_status: 'running',
        next_run_iso: new Date().toISOString(),
        automation_on: true
      };
    }

    return {
      system_status: row[0] as 'running' | 'paused' | 'error',
      next_run_iso: row[1],
      automation_on: row[2] === 'true'
    };
  }

  async updateSystemStatus(status: Partial<SystemStatus>): Promise<void> {
    const current = await this.getSystemStatus();
    const updated = { ...current, ...status };

    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: 'status!A2:C2',
      valueInputOption: 'RAW',
      requestBody: {
        values: [[updated.system_status, updated.next_run_iso, updated.automation_on.toString()]]
      }
    });
  }

  async getPendingSchedules(): Promise<ScheduleEntry[]> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'schedule!A2:N',
    });

    const rows = response.data.values || [];
    const now = new Date();

    return rows
      .map(row => this.rowToScheduleEntry(row))
      .filter(entry => {
        if (entry.status !== 'pending') return false;
        const scheduleTime = this.getScheduleDateTime(entry.date_iso, entry.slot_label);
        return scheduleTime <= now;
      });
  }

  async getScheduleById(id: string): Promise<ScheduleEntry | null> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'schedule!A2:N',
    });

    const rows = response.data.values || [];
    const row = rows.find(r => r[0] === id);
    
    return row ? this.rowToScheduleEntry(row) : null;
  }

  async addScheduleEntry(entry: ScheduleEntry): Promise<void> {
    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: 'schedule!A:N',
      valueInputOption: 'RAW',
      requestBody: {
        values: [this.scheduleEntryToRow(entry)]
      }
    });
  }

  async updateScheduleEntry(id: string, updates: Partial<ScheduleEntry>): Promise<void> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'schedule!A2:N',
    });

    const rows = response.data.values || [];
    const rowIndex = rows.findIndex(r => r[0] === id);
    
    if (rowIndex === -1) {
      throw new Error(`Schedule entry ${id} not found`);
    }

    const currentEntry = this.rowToScheduleEntry(rows[rowIndex]);
    const updatedEntry = { ...currentEntry, ...updates };
    
    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `schedule!A${rowIndex + 2}:N${rowIndex + 2}`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [this.scheduleEntryToRow(updatedEntry)]
      }
    });
  }

  async addLog(level: LogLevel, message: string, meta?: any): Promise<void> {
    const logEntry: LogEntry = {
      timestamp_iso: new Date().toISOString(),
      level,
      message,
      meta_json: meta ? JSON.stringify(meta) : ''
    };

    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: 'logs!A:D',
      valueInputOption: 'RAW',
      requestBody: {
        values: [[logEntry.timestamp_iso, logEntry.level, logEntry.message, logEntry.meta_json]]
      }
    });

    console.log(`[${level.toUpperCase()}] ${message}`, meta || '');
  }

  async addAnalytics(analytics: AnalyticsEntry): Promise<void> {
    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: 'analytics!A:F',
      valueInputOption: 'RAW',
      requestBody: {
        values: [[
          analytics.schedule_id,
          analytics.fetched_at,
          analytics.views,
          analytics.likes,
          analytics.comments,
          analytics.retention_pct
        ]]
      }
    });
  }

  async getAnalytics(limit?: number): Promise<AnalyticsEntry[]> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'analytics!A2:F',
    });

    const rows = response.data.values || [];
    const analytics = rows.map(row => ({
      schedule_id: row[0],
      fetched_at: row[1],
      views: parseInt(row[2]) || 0,
      likes: parseInt(row[3]) || 0,
      comments: parseInt(row[4]) || 0,
      retention_pct: parseFloat(row[5]) || 0
    }));

    return limit ? analytics.slice(-limit) : analytics;
  }

  async getConfig(key: string): Promise<string | null> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'config!A2:B',
    });

    const rows = response.data.values || [];
    const row = rows.find(r => r[0] === key);
    
    return row ? row[1] : null;
  }

  async setConfig(key: string, value: string): Promise<void> {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: 'config!A2:B',
    });

    const rows = response.data.values || [];
    const rowIndex = rows.findIndex(r => r[0] === key);
    
    if (rowIndex === -1) {
      // Add new config
      await this.sheets.spreadsheets.values.append({
        spreadsheetId: this.spreadsheetId,
        range: 'config!A:B',
        valueInputOption: 'RAW',
        requestBody: {
          values: [[key, value]]
        }
      });
    } else {
      // Update existing config
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `config!A${rowIndex + 2}:B${rowIndex + 2}`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[key, value]]
        }
      });
    }
  }

  private rowToScheduleEntry(row: any[]): ScheduleEntry {
    return {
      id: row[0] || '',
      date_iso: row[1] || '',
      slot_label: row[2] || 'morning',
      shlok_ref: row[3] || '',
      script_text: row[4] || '',
      caption: row[5] || '',
      hashtags_csv: row[6] || '',
      tts_path: row[7] || '',
      video_path: row[8] || '',
      ig_post_url: row[9] || '',
      status: row[10] || 'pending',
      attempts: parseInt(row[11]) || 0,
      last_error: row[12] || '',
      created_at: row[13] || new Date().toISOString()
    };
  }

  private scheduleEntryToRow(entry: ScheduleEntry): any[] {
    return [
      entry.id,
      entry.date_iso,
      entry.slot_label,
      entry.shlok_ref,
      entry.script_text,
      entry.caption,
      entry.hashtags_csv,
      entry.tts_path,
      entry.video_path,
      entry.ig_post_url,
      entry.status,
      entry.attempts.toString(),
      entry.last_error,
      entry.created_at
    ];
  }

  private getScheduleDateTime(dateIso: string, slot: string): Date {
    const date = new Date(dateIso);
    const hours = slot === 'morning' ? 8 : slot === 'afternoon' ? 14 : 20;
    date.setHours(hours, 0, 0, 0);
    return date;
  }
}
