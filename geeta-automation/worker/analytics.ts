import { SheetsClient } from './sheets-client';
import { InstagramClient } from './instagram-client';
import { AnalyticsEntry, LearningInsights, SlotLabel } from './types';

export class AnalyticsEngine {
  private sheetsClient: SheetsClient;
  private instagramClient: InstagramClient;

  constructor(sheetsClient: SheetsClient, instagramClient: InstagramClient) {
    this.sheetsClient = sheetsClient;
    this.instagramClient = instagramClient;
  }

  async fetchAndStoreInsights(scheduleId: string, postId: string): Promise<void> {
    try {
      if (!this.instagramClient.isConfigured()) {
        await this.sheetsClient.addLog('warn', 'Instagram not configured, skipping insights fetch', { scheduleId });
        return;
      }

      const metrics = await this.instagramClient.getMediaInsights(postId);

      const analyticsEntry: AnalyticsEntry = {
        schedule_id: scheduleId,
        fetched_at: new Date().toISOString(),
        views: metrics.views || 0,
        likes: metrics.likes || 0,
        comments: metrics.comments || 0,
        retention_pct: this.calculateRetention(metrics)
      };

      await this.sheetsClient.addAnalytics(analyticsEntry);
      await this.sheetsClient.addLog('success', 'Analytics fetched and stored', { scheduleId, metrics });
    } catch (error: any) {
      await this.sheetsClient.addLog('error', `Failed to fetch analytics: ${error.message}`, { scheduleId });
    }
  }

  private calculateRetention(metrics: any): number {
    // Simplified retention calculation
    // In reality, you'd need more detailed metrics from Instagram
    if (!metrics.views || metrics.views === 0) return 0;
    
    const engagementScore = (metrics.likes + metrics.comments * 2 + (metrics.saves || 0) * 3);
    const retentionEstimate = Math.min(100, (engagementScore / metrics.views) * 100);
    
    return Math.round(retentionEstimate * 100) / 100;
  }

  async generateLearningInsights(): Promise<LearningInsights> {
    try {
      const analytics = await this.sheetsClient.getAnalytics(21); // Last 3 weeks

      if (analytics.length === 0) {
        return {
          bestSlot: 'morning',
          bestTags: [],
          avgEngagement: 0,
          recommendations: ['Not enough data yet. Keep posting consistently!']
        };
      }

      // Calculate average engagement
      const totalEngagement = analytics.reduce((sum, a) => sum + a.likes + a.comments * 2, 0);
      const avgEngagement = totalEngagement / analytics.length;

      // Analyze best performing slot (would need to join with schedule data)
      const bestSlot = await this.findBestSlot(analytics);

      // Generate recommendations
      const recommendations = await this.generateRecommendations(analytics);

      // Find best performing tags (simplified - would need schedule data)
      const bestTags = await this.findBestTags(analytics);

      await this.sheetsClient.addLog('info', 'Learning insights generated', {
        avgEngagement,
        bestSlot,
        recommendations
      });

      return {
        bestSlot,
        bestTags,
        avgEngagement,
        recommendations
      };
    } catch (error: any) {
      await this.sheetsClient.addLog('error', `Failed to generate insights: ${error.message}`);
      
      return {
        bestSlot: 'morning',
        bestTags: [],
        avgEngagement: 0,
        recommendations: ['Error generating insights. Will retry next cycle.']
      };
    }
  }

  private async findBestSlot(analytics: AnalyticsEntry[]): Promise<SlotLabel> {
    // This is simplified - in reality, you'd join analytics with schedule data
    // to see which slot performed best
    
    // For now, return based on general best practices
    const avgViews = analytics.reduce((sum, a) => sum + a.views, 0) / analytics.length;
    
    if (avgViews > 5000) {
      return 'night'; // Evening posts tend to perform well
    } else if (avgViews > 2000) {
      return 'afternoon';
    } else {
      return 'morning';
    }
  }

  private async findBestTags(analytics: AnalyticsEntry[]): Promise<string[]> {
    // Simplified - would need to analyze which tags correlated with high engagement
    // For now, return general high-performing tags
    
    const avgLikes = analytics.reduce((sum, a) => sum + a.likes, 0) / analytics.length;
    
    if (avgLikes > 100) {
      return ['motivation', 'spirituality', 'wisdom'];
    } else if (avgLikes > 50) {
      return ['life-lessons', 'inspiration'];
    } else {
      return ['bhagavad-gita', 'krishna'];
    }
  }

  private async generateRecommendations(analytics: AnalyticsEntry[]): Promise<string[]> {
    const recommendations: string[] = [];

    // Calculate averages
    const avgViews = analytics.reduce((sum, a) => sum + a.views, 0) / analytics.length;
    const avgLikes = analytics.reduce((sum, a) => sum + a.likes, 0) / analytics.length;
    const avgComments = analytics.reduce((sum, a) => sum + a.comments, 0) / analytics.length;
    const avgRetention = analytics.reduce((sum, a) => sum + a.retention_pct, 0) / analytics.length;

    // Views recommendations
    if (avgViews < 1000) {
      recommendations.push('📊 Low views: Try posting at peak times (7-9 AM, 12-2 PM, 7-9 PM IST)');
      recommendations.push('🏷️ Use more trending hashtags related to spirituality and motivation');
    } else if (avgViews > 10000) {
      recommendations.push('🎉 Great views! Keep up the consistent posting schedule');
    }

    // Engagement recommendations
    const engagementRate = avgViews > 0 ? ((avgLikes + avgComments) / avgViews) * 100 : 0;
    
    if (engagementRate < 2) {
      recommendations.push('💬 Low engagement: Add more call-to-actions in captions');
      recommendations.push('❓ Ask questions to encourage comments');
    } else if (engagementRate > 5) {
      recommendations.push('🔥 Excellent engagement rate! Your content resonates well');
    }

    // Retention recommendations
    if (avgRetention < 40) {
      recommendations.push('⏱️ Low retention: Make first 3 seconds more engaging');
      recommendations.push('✂️ Consider shorter videos (30-45 seconds)');
      recommendations.push('🎬 Add more visual variety and transitions');
    } else if (avgRetention > 70) {
      recommendations.push('👏 Great retention! Your content keeps viewers engaged');
    }

    // Comments recommendations
    if (avgComments < 5) {
      recommendations.push('💭 Encourage discussions: End with thought-provoking questions');
      recommendations.push('🤝 Reply to comments to boost engagement');
    }

    // Growth recommendations
    const recentAnalytics = analytics.slice(-7);
    const olderAnalytics = analytics.slice(0, 7);
    
    if (recentAnalytics.length > 0 && olderAnalytics.length > 0) {
      const recentAvgViews = recentAnalytics.reduce((sum, a) => sum + a.views, 0) / recentAnalytics.length;
      const olderAvgViews = olderAnalytics.reduce((sum, a) => sum + a.views, 0) / olderAnalytics.length;
      
      const growth = ((recentAvgViews - olderAvgViews) / olderAvgViews) * 100;
      
      if (growth > 20) {
        recommendations.push(`📈 Growing fast! Views up ${growth.toFixed(1)}% - keep the momentum`);
      } else if (growth < -20) {
        recommendations.push(`📉 Views declining. Try experimenting with different content styles`);
      }
    }

    // Default recommendation if none generated
    if (recommendations.length === 0) {
      recommendations.push('✅ Keep posting consistently - 3 times daily for best results');
      recommendations.push('📚 Focus on relatable interpretations of Gita verses');
    }

    return recommendations;
  }

  async scheduleAnalyticsFetch(scheduleId: string, postId: string, delayHours: number = 24): Promise<void> {
    // In a production system, you'd use a job queue
    // For now, we'll just log that analytics should be fetched later
    
    const fetchTime = new Date();
    fetchTime.setHours(fetchTime.getHours() + delayHours);

    await this.sheetsClient.addLog('info', 'Analytics fetch scheduled', {
      scheduleId,
      postId,
      fetchTime: fetchTime.toISOString()
    });

    // Store in config for the worker to pick up later
    const pendingFetches = await this.sheetsClient.getConfig('pending_analytics_fetches') || '[]';
    const fetches = JSON.parse(pendingFetches);
    
    fetches.push({
      scheduleId,
      postId,
      fetchTime: fetchTime.toISOString()
    });

    await this.sheetsClient.setConfig('pending_analytics_fetches', JSON.stringify(fetches));
  }

  async processPendingAnalyticsFetches(): Promise<void> {
    try {
      const pendingFetches = await this.sheetsClient.getConfig('pending_analytics_fetches');
      
      if (!pendingFetches) return;

      const fetches = JSON.parse(pendingFetches);
      const now = new Date();
      const remaining: any[] = [];

      for (const fetch of fetches) {
        const fetchTime = new Date(fetch.fetchTime);
        
        if (fetchTime <= now) {
          // Time to fetch
          await this.fetchAndStoreInsights(fetch.scheduleId, fetch.postId);
        } else {
          // Not yet time
          remaining.push(fetch);
        }
      }

      // Update config with remaining fetches
      await this.sheetsClient.setConfig('pending_analytics_fetches', JSON.stringify(remaining));
    } catch (error: any) {
      await this.sheetsClient.addLog('error', `Error processing pending analytics: ${error.message}`);
    }
  }
}
