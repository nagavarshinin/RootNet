const POSITIVE_WORDS = ['great', 'good', 'fast', 'helpful', 'smooth', 'awesome', 'fixed', 'excellent', 'friendly', 'happy', 'love', 'clear', 'easy', 'quick', 'best'];
const NEGATIVE_WORDS = ['bad', 'slow', 'late', 'expensive', 'broken', 'poor', 'rude', 'wait', 'delay', 'still', 'worse', 'terrible', 'issue', 'problem', 'unhappy'];

const THEME_KEYWORDS = {
  speed: ['fast', 'quick', 'slow', 'wait', 'delay', 'time', 'long'],
  quality: ['fixed', 'repair', 'broken', 'issue', 'smooth', 'quality', 'work'],
  communication: ['clear', 'explained', 'update', 'notify', 'friendly', 'rude', 'helpful'],
  battery: ['battery', 'charge', 'thermal', 'overheat', 'voltage'],
  pricing: ['price', 'cost', 'expensive', 'cheap', 'fair', 'bill'],
};

export const feedbackAgent = {
  name: 'Feedback Agent',

  analyze({ rating, comment }) {
    const text = String(comment || '').toLowerCase();
    let score = rating >= 4 ? 1 : rating <= 2 ? -1 : 0;

    for (const word of POSITIVE_WORDS) {
      if (text.includes(word)) score += 1;
    }
    for (const word of NEGATIVE_WORDS) {
      if (text.includes(word)) score -= 1;
    }

    const sentiment = score >= 1 ? 'positive' : score <= -1 ? 'negative' : 'neutral';

    const themes = [];
    for (const [theme, words] of Object.entries(THEME_KEYWORDS)) {
      if (words.some((w) => text.includes(w))) themes.push(theme);
    }
    if (themes.length === 0) themes.push('general');

    const summary =
      sentiment === 'positive'
        ? `Positive experience (${rating}/5) mentioning ${themes.join(', ')}.`
        : sentiment === 'negative'
        ? `Needs follow-up (${rating}/5) regarding ${themes.join(', ')}.`
        : `Balanced feedback (${rating}/5) covering ${themes.join(', ')}.`;

    return { sentiment, themes, summary };
  },
};
