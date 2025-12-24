import axios from 'axios';
import * as fs from 'fs';
import { InstagramPostResult, EngagementMetrics } from './types';

export class InstagramClient {
  private accessToken?: string;
  private businessAccountId?: string;
  private baseUrl = 'https://graph.facebook.com/v18.0';

  constructor(accessToken?: string, businessAccountId?: string) {
    this.accessToken = accessToken;
    this.businessAccountId = businessAccountId;
  }

  isConfigured(): boolean {
    return !!(this.accessToken && this.businessAccountId);
  }

  async uploadReel(
    videoUrl: string,
    caption: string,
    coverUrl?: string
  ): Promise<InstagramPostResult> {
    if (!this.isConfigured()) {
      throw new Error('Instagram credentials not configured');
    }

    try {
      // Step 1: Create media container
      const containerResponse = await axios.post(
        `${this.baseUrl}/${this.businessAccountId}/media`,
        {
          media_type: 'REELS',
          video_url: videoUrl,
          caption: caption,
          cover_url: coverUrl,
          share_to_feed: true,
          access_token: this.accessToken
        }
      );

      const containerId = containerResponse.data.id;

      // Step 2: Poll for container status
      await this.waitForContainerReady(containerId);

      // Step 3: Publish the reel
      const publishResponse = await axios.post(
        `${this.baseUrl}/${this.businessAccountId}/media_publish`,
        {
          creation_id: containerId,
          access_token: this.accessToken
        }
      );

      const postId = publishResponse.data.id;

      // Get post permalink
      const mediaResponse = await axios.get(
        `${this.baseUrl}/${postId}`,
        {
          params: {
            fields: 'permalink',
            access_token: this.accessToken
          }
        }
      );

      return {
        postUrl: mediaResponse.data.permalink,
        postId: postId
      };
    } catch (error: any) {
      const errorMsg = error.response?.data?.error?.message || error.message;
      throw new Error(`Instagram upload failed: ${errorMsg}`);
    }
  }

  private async waitForContainerReady(containerId: string, maxAttempts: number = 30): Promise<void> {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const response = await axios.get(
          `${this.baseUrl}/${containerId}`,
          {
            params: {
              fields: 'status_code',
              access_token: this.accessToken
            }
          }
        );

        const statusCode = response.data.status_code;

        if (statusCode === 'FINISHED') {
          return;
        } else if (statusCode === 'ERROR') {
          throw new Error('Media container processing failed');
        }

        // Wait 10 seconds before next check
        await new Promise(resolve => setTimeout(resolve, 10000));
      } catch (error: any) {
        if (i === maxAttempts - 1) {
          throw error;
        }
      }
    }

    throw new Error('Media container processing timeout');
  }

  async getMediaInsights(postId: string): Promise<EngagementMetrics> {
    if (!this.isConfigured()) {
      throw new Error('Instagram credentials not configured');
    }

    try {
      // Get basic metrics
      const response = await axios.get(
        `${this.baseUrl}/${postId}`,
        {
          params: {
            fields: 'like_count,comments_count,insights.metric(plays,reach,saved,shares)',
            access_token: this.accessToken
          }
        }
      );

      const data = response.data;
      const insights = data.insights?.data || [];

      const getMetricValue = (metricName: string): number => {
        const metric = insights.find((i: any) => i.name === metricName);
        return metric?.values?.[0]?.value || 0;
      };

      return {
        views: getMetricValue('plays'),
        likes: data.like_count || 0,
        comments: data.comments_count || 0,
        shares: getMetricValue('shares'),
        saves: getMetricValue('saved'),
        reach: getMetricValue('reach')
      };
    } catch (error: any) {
      const errorMsg = error.response?.data?.error?.message || error.message;
      throw new Error(`Failed to fetch insights: ${errorMsg}`);
    }
  }

  async testConnection(): Promise<boolean> {
    if (!this.isConfigured()) {
      return false;
    }

    try {
      const response = await axios.get(
        `${this.baseUrl}/${this.businessAccountId}`,
        {
          params: {
            fields: 'id,username',
            access_token: this.accessToken
          }
        }
      );

      return !!response.data.id;
    } catch (error) {
      return false;
    }
  }

  async getAccountInfo(): Promise<{ id: string; username: string } | null> {
    if (!this.isConfigured()) {
      return null;
    }

    try {
      const response = await axios.get(
        `${this.baseUrl}/${this.businessAccountId}`,
        {
          params: {
            fields: 'id,username,followers_count,media_count',
            access_token: this.accessToken
          }
        }
      );

      return response.data;
    } catch (error) {
      return null;
    }
  }

  generateManualPostInstructions(videoUrl: string, caption: string): string {
    return `
📱 MANUAL POSTING INSTRUCTIONS

Since Instagram API credentials are not configured, please post manually:

1. Download the video from: ${videoUrl}

2. Open Instagram app on your phone

3. Tap the + button and select "Reel"

4. Upload the downloaded video

5. Use this caption:
${caption}

6. Post the reel

7. After posting, copy the reel URL and update the schedule entry in the Google Sheet

Note: To enable automatic posting, configure Instagram Business Account and Access Token in the .env file.
`;
  }
}
