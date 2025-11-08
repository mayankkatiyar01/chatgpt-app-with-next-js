import * as fs from 'fs';
import * as path from 'path';
import { Shlok, ContentGenerationResult, SlotLabel, LearningInsights, AnalyticsEntry } from './types';

export class ContentGenerator {
  private shloks: Shlok[];
  private usedShlokIds: Set<string> = new Set();

  constructor() {
    const shloksPath = path.join(__dirname, '../data/shloks.json');
    this.shloks = JSON.parse(fs.readFileSync(shloksPath, 'utf-8'));
  }

  generateContent(insights?: LearningInsights): ContentGenerationResult {
    // Select shlok based on insights or randomly
    const shlok = this.selectShlok(insights);
    
    // Generate script
    const script = this.generateScript(shlok, insights);
    
    // Generate caption
    const caption = this.generateCaption(shlok);
    
    // Generate hashtags
    const hashtags = this.generateHashtags(shlok, insights);

    return { shlok, script, caption, hashtags };
  }

  private selectShlok(insights?: LearningInsights): Shlok {
    let availableShloks = this.shloks.filter(s => !this.usedShlokIds.has(s.id));
    
    // Reset if all used
    if (availableShloks.length === 0) {
      this.usedShlokIds.clear();
      availableShloks = this.shloks;
    }

    // Prefer tags that performed well
    if (insights && insights.bestTags.length > 0) {
      const preferredShloks = availableShloks.filter(s => 
        s.tags.some(tag => insights.bestTags.includes(tag))
      );
      
      if (preferredShloks.length > 0) {
        availableShloks = preferredShloks;
      }
    }

    // Select random from available
    const selected = availableShloks[Math.floor(Math.random() * availableShloks.length)];
    this.usedShlokIds.add(selected.id);
    
    return selected;
  }

  private generateScript(shlok: Shlok, insights?: LearningInsights): string {
    // Create engaging short-form script (30-60 seconds)
    const hookVariations = [
      `Did you know what Krishna said about ${shlok.tags[0]}?`,
      `Here's ancient wisdom that will change your life...`,
      `The Bhagavad Gita teaches us something powerful...`,
      `Want to know the secret to ${shlok.tags[0]}?`,
      `This 5000-year-old wisdom is still relevant today...`
    ];

    const hook = hookVariations[Math.floor(Math.random() * hookVariations.length)];
    
    // Keep it short and punchy for reels
    const script = `${hook}

${shlok.interpretation}

This is from Chapter ${shlok.chapter}, Verse ${shlok.verse} of the Bhagavad Gita.

Remember: ${this.extractKeyTakeaway(shlok)}

Follow for more daily wisdom from the Gita! 🙏`;

    return script;
  }

  private extractKeyTakeaway(shlok: Shlok): string {
    // Extract a one-liner from interpretation
    const sentences = shlok.interpretation.split('.');
    return sentences[0].trim() + '.';
  }

  private generateCaption(shlok: Shlok): string {
    return `🕉️ Bhagavad Gita Wisdom | Chapter ${shlok.chapter}, Verse ${shlok.verse}

${shlok.interpretation}

Sanskrit: ${shlok.sanskrit}

Translation: ${shlok.translation}

💭 What does this verse mean to you? Share in comments!

Follow @geetareels for daily wisdom 🙏`;
  }

  private generateHashtags(shlok: Shlok, insights?: LearningInsights): string[] {
    const baseHashtags = [
      '#BhagavadGita',
      '#Gita',
      '#Krishna',
      '#SpiritualWisdom',
      '#HinduPhilosophy',
      '#AncientWisdom',
      '#Spirituality',
      '#Motivation',
      '#LifeLessons',
      '#IndianCulture'
    ];

    // Add tag-specific hashtags
    const tagHashtags = shlok.tags.map(tag => 
      '#' + tag.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('')
    );

    // Combine and limit to 20-25 hashtags
    let allHashtags = [...baseHashtags, ...tagHashtags];
    
    // Add trending if insights suggest
    if (insights && insights.bestTags.length > 0) {
      const trendingHashtags = insights.bestTags.map(tag => 
        '#' + tag.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('')
      );
      allHashtags = [...allHashtags, ...trendingHashtags];
    }

    // Remove duplicates and limit
    return [...new Set(allHashtags)].slice(0, 25);
  }

  generateLearningInsights(analytics: AnalyticsEntry[]): LearningInsights {
    if (analytics.length === 0) {
      return {
        bestSlot: 'morning',
        bestTags: [],
        avgEngagement: 0,
        recommendations: ['Not enough data yet. Keep posting!']
      };
    }

    // Calculate average engagement
    const avgEngagement = analytics.reduce((sum, a) => sum + a.likes + a.comments, 0) / analytics.length;

    // Find best performing slot (would need schedule data joined with analytics)
    const bestSlot: SlotLabel = 'morning'; // Simplified for now

    // Extract recommendations
    const recommendations: string[] = [];
    
    const avgRetention = analytics.reduce((sum, a) => sum + a.retention_pct, 0) / analytics.length;
    if (avgRetention < 50) {
      recommendations.push('Try shorter hooks (first 3 seconds)');
      recommendations.push('Add more visual variety');
    }

    const avgViews = analytics.reduce((sum, a) => sum + a.views, 0) / analytics.length;
    if (avgViews < 1000) {
      recommendations.push('Post at peak times (7-9 AM, 12-2 PM, 7-9 PM)');
      recommendations.push('Use more trending hashtags');
    }

    return {
      bestSlot,
      bestTags: [], // Would analyze which tags performed best
      avgEngagement,
      recommendations
    };
  }

  generateWeekSchedule(startDate: Date, insights?: LearningInsights): Array<{
    date: Date;
    slot: SlotLabel;
    content: ContentGenerationResult;
  }> {
    const schedule = [];
    const slots: SlotLabel[] = ['morning', 'afternoon', 'night'];

    for (let day = 0; day < 7; day++) {
      const date = new Date(startDate);
      date.setDate(date.getDate() + day);

      for (const slot of slots) {
        const content = this.generateContent(insights);
        schedule.push({ date, slot, content });
      }
    }

    return schedule;
  }
}
