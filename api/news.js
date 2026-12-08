// GET /api/news -> [{ time, title, source, url, coins: ['ETH', ...] }]
// Pulls public crypto RSS feeds and tags each headline with the markets it mentions,
// so the terminal can pin it to the right chart.
const FEEDS = [
  ['https://cointelegraph.com/rss', 'Cointelegraph'],
  ['https://www.coindesk.com/arc/outboundfeeds/rss/', 'CoinDesk'],
  ['https://decrypt.co/feed', 'Decrypt']
];
const TAGS = {
  BTC: /\b(bitcoin|btc)\b/i,
  ETH: /\b(ethereum|ether|eth)\b/i,
  SOL: /\b(solana|sol)\b/i,
  HYPE: /\b(hyperliquid|hype)\b/i,
  VIRTUAL: /\bvirtuals( protocol)?\b/i,
  AERO: /\baerodrome\b/i
};

const pick = (s, tag) => {
  const m = s.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'i'));
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").trim();
};

async function feed([url, source]) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 CorvelNews/1.0' }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return [];
    const xml = await r.text();
    return xml.split(/<item[\s>]/i).slice(1).map(it => {
      const title = pick(it, 'title'), link = pick(it, 'link'), date = pick(it, 'pubDate') || pick(it, 'dc:date');
      const t = Date.parse(date);
      const coins = Object.keys(TAGS).filter(k => TAGS[k].test(title));
      return title && t ? { time: new Date(t).toISOString(), title, source, url: link, coins } : null;
    }).filter(Boolean);
  } catch { return []; }
}

module.exports = async (req, res) => {
  const all = (await Promise.all(FEEDS.map(feed))).flat()
    .filter(n => n.coins.length)
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
    .slice(0, 80);
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.status(200).json(all);
};
