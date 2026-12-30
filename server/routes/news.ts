import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import db, { syncDatabase } from '../db/database';
import { requireAuth, requireAdmin } from '../middleware/auth';
import { bot } from '../telegram/bot';
import { clearSitemapCache } from '../seo/sitemap';
import { sendNewsToTelegram } from '../services/newsCron';
import { optimizeImageToWebpDataUrl } from '../services/utils';

const router = express.Router();

// ALL /api/news/cron-trigger (External Cron webhook for cron-job.org or monitoring)
// Must be defined BEFORE /:id so Express doesn't treat 'cron-trigger' as a news article ID
router.all('/cron-trigger', async (req, res) => {
  try {
    const { fetchAndProcessNews } = await import('../services/newsCron');
    fetchAndProcessNews().catch(err => console.error('[News API] cron-trigger background error:', err));
    res.json({ status: 'ok', message: 'عملیات واکشی و انتشار اخبار هوش مصنوعی آغاز شد.' });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'خطا در فعال‌سازی واکشی اخبار' });
  }
});

// GET /api/news/admin/cron-logs (Admin: Get latest bot logs)
router.get('/admin/cron-logs', requireAuth, requireAdmin, (req, res) => {
  try {
    const logPath = path.join(process.cwd(), 'server', 'data', 'news-cron.log');
    if (!fs.existsSync(logPath)) {
      return res.json({ logs: 'هنوز فایلی ثبت نشده است.' });
    }
    const content = fs.readFileSync(logPath, 'utf8');
    const lines = content.trim().split('\n');
    const recent = lines.slice(-200).join('\n');
    res.json({ logs: recent });
  } catch (error) {
    console.error('[News API] Error reading cron logs:', error);
    res.status(500).json({ error: 'خطا در خواندن فایل لاگ' });
  }
});

// POST /api/news/admin/trigger (Admin: Trigger immediate news fetch)
router.post('/admin/trigger', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { fetchAndProcessNews } = await import('../services/newsCron');
    await fetchAndProcessNews();
    res.json({ message: 'فرآیند واکشی اخبار با موفقیت اجرا شد و در وبلاگ و کانال تلگرام قرار گرفت.' });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'خطا در اجرای واکشی' });
  }
});

// POST /api/news/admin/generate-guide (Admin: Generate AI Educational Guide)
router.post('/admin/generate-guide', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { topic, template } = req.body || {};
    const { generateEducationalGuide } = await import('../services/guideGenerator');
    const result = await generateEducationalGuide(topic, template);
    res.json({
      success: true,
      guide: result
    });
  } catch (error: any) {
    console.error('[News API] Error generating educational guide:', error);
    res.status(500).json({ error: error?.message || 'خطا در تولید مقاله هوشمند' });
  }
});

const NEWS_SUMMARY_SELECT = `
  id, title,
  substr(content, 1, 420) AS content,
  length(content) AS contentLength,
  tags, source, slug, createdAt,
  length(image) AS imageLength,
  CASE WHEN substr(image, 1, 4) = 'http' THEN image ELSE NULL END AS externalImage
`;

const NEWS_FULL_TEXT_SELECT = `
  id, title, content,
  length(content) AS contentLength,
  tags, source, slug, createdAt,
  length(image) AS imageLength,
  CASE WHEN substr(image, 1, 4) = 'http' THEN image ELSE NULL END AS externalImage
`;

function buildCoverUrl(id: number, imageLength: number | null | undefined, externalImage: string | null | undefined): string {
  if (externalImage) return externalImage;
  if (imageLength && imageLength > 0) {
    return `/api/news/${id}/cover.webp?v=${id}-${imageLength}`;
  }
  return '/default-news-cover.webp';
}

function formatNewsRow(row: any) {
  if (!row) return row;
  const contentLen = Number(row.contentLength || (row.content ? row.content.length : 0));
  const readingMinutes = Math.max(1, Math.ceil(contentLen / 1000));
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    readingMinutes,
    tags: row.tags,
    source: row.source,
    slug: row.slug,
    createdAt: row.createdAt,
    image: buildCoverUrl(Number(row.id), row.imageLength, row.externalImage),
  };
}

function setPublicBlogCache(res: express.Response, maxAge = 60, sMaxAge = 300, swr = 3600) {
  res.setHeader('Cache-Control', `public, max-age=${maxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`);
}

// GET /api/news/:id/cover.webp (Public: Binary WebP cover image, edge-cacheable)
router.get('/:id/cover.webp', (req, res) => {
  try {
    const { id } = req.params;
    const row = (/^\d+$/.test(id)
      ? db.prepare('SELECT id, image FROM news WHERE id = ?').get(id)
      : db.prepare('SELECT id, image FROM news WHERE slug = ?').get(id)) as { id: number; image?: string | null } | undefined;

    if (!row) {
      return res.status(404).end();
    }

    const raw = row.image || '';
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      return res.redirect(302, raw);
    }

    let buffer: Buffer | null = null;
    let contentType = 'image/webp';

    if (raw.startsWith('data:image/')) {
      const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        contentType = match[1];
        buffer = Buffer.from(match[2], 'base64');
      }
    } else if (raw && !raw.startsWith('/')) {
      buffer = Buffer.from(raw, 'base64');
    }

    if (!buffer || buffer.length === 0) {
      const defaultPath = path.join(process.cwd(), 'public', 'default-news-cover.webp');
      if (fs.existsSync(defaultPath)) {
        buffer = fs.readFileSync(defaultPath);
        contentType = 'image/webp';
      } else {
        return res.status(404).end();
      }
    }

    const etag = `"${crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12)}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const hasVersion = Boolean(req.query.v);
    res.setHeader('Content-Type', contentType);
    res.setHeader('ETag', etag);
    res.setHeader(
      'Cache-Control',
      hasVersion
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
    );
    res.setHeader('x-no-compression', '1');
    return res.send(buffer);
  } catch (error) {
    console.error('[News API] Error serving cover image:', error);
    return res.status(500).end();
  }
});

// GET /api/news (Public: List all news without base64 blobs)
router.get('/', (req, res) => {
  try {
    const isAdmin = req.query.admin === '1';
    const isSummary = req.query.summary === '1';
    const limitParam = req.query.limit ? Math.min(Math.max(parseInt(String(req.query.limit), 10) || 50, 1), 200) : null;
    const offsetParam = req.query.offset ? Math.max(parseInt(String(req.query.offset), 10) || 0, 0) : 0;

    if (isAdmin) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      setPublicBlogCache(res, 60, 300, 3600);
    }

    const cols = isSummary ? NEWS_SUMMARY_SELECT : NEWS_FULL_TEXT_SELECT;
    const sql = limitParam !== null
      ? `SELECT ${cols} FROM news ORDER BY id DESC LIMIT ? OFFSET ?`
      : `SELECT ${cols} FROM news ORDER BY id DESC`;
    const rows = limitParam !== null
      ? db.prepare(sql).all(limitParam, offsetParam)
      : db.prepare(sql).all();

    res.json((rows as any[]).map(formatNewsRow));
  } catch (error) {
    console.error('[News API] Error fetching news:', error);
    res.status(500).json({ error: 'خطا در دریافت لیست اخبار' });
  }
});

// Helper to normalize and ensure proper JSON tags
function normalizeTagsArray(rawTags: any, defaultSource?: string): string[] {
  let list: string[] = [];
  if (Array.isArray(rawTags)) {
    list = rawTags.map(t => String(t).trim()).filter(Boolean);
  } else if (typeof rawTags === 'string' && rawTags.trim()) {
    const trimmed = rawTags.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) {
          list = arr.map(t => String(t).trim()).filter(Boolean);
        }
      } catch {}
    }
    if (list.length === 0) {
      list = trimmed.split(/[,،\n]+/).map(t => t.trim()).filter(Boolean);
    }
  }

  if (defaultSource === 'guide') {
    if (!list.includes('مقالات آموزشی')) list.unshift('مقالات آموزشی');
    if (!list.includes('آموزش')) list.splice(1, 0, 'آموزش');
  }

  return Array.from(new Set(list));
}

// GET /api/news/tag/:tag (Public: Get news by tag)
router.get('/tag/:tag', (req, res) => {
  try {
    const { tag } = req.params;
    const cols = req.query.summary === '1' ? NEWS_SUMMARY_SELECT : NEWS_FULL_TEXT_SELECT;
    setPublicBlogCache(res, 60, 300, 3600);

    let news: any[];
    if (tag === 'مقالات آموزشی' || tag === 'آموزش' || tag === 'guide') {
      news = db.prepare(`SELECT ${cols} FROM news WHERE source = 'guide' OR tags LIKE '%"مقالات آموزشی"%' OR tags LIKE '%"آموزش"%' OR tags LIKE '%آموزش%' ORDER BY id DESC`).all();
    } else if (tag === 'news' || tag === 'اخبار') {
      news = db.prepare(`SELECT ${cols} FROM news WHERE (source = 'cron' OR tags LIKE '%"news"%' OR tags LIKE '%"اخبار"%') AND (source != 'guide') ORDER BY id DESC`).all();
    } else {
      news = db.prepare(`SELECT ${cols} FROM news WHERE tags LIKE ? OR tags LIKE ? ORDER BY id DESC`).all(`%"${tag}"%`, `%${tag}%`);
    }
    res.json(news.map(formatNewsRow));
  } catch (error) {
    console.error('[News API] Error fetching news by tag:', error);
    res.status(500).json({ error: 'خطا در دریافت اخبار بر اساس تگ' });
  }
});

// GET /api/news/:id (Public: Get single news - numeric ID or slug)
router.get('/:id', (req, res) => {
  try {
    const { id } = req.params;
    if (req.query.admin === '1') {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      setPublicBlogCache(res, 120, 600, 86400);
    }

    let item: any;
    if (/^\d+$/.test(id)) {
      item = db.prepare(`SELECT ${NEWS_FULL_TEXT_SELECT} FROM news WHERE id = ?`).get(id);
    } else {
      item = db.prepare(`SELECT ${NEWS_FULL_TEXT_SELECT} FROM news WHERE slug = ?`).get(id);
    }
    if (!item) {
      return res.status(404).json({ error: 'خبر پیدا نشد' });
    }
    res.json(formatNewsRow(item));
  } catch (error) {
    console.error('[News API] Error fetching news item:', error);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

function getDefaultNewsCoverDataUrl(): string | null {
  try {
    const coverPath = path.join(process.cwd(), 'public', 'default-news-cover.webp');
    if (fs.existsSync(coverPath)) {
      const b64 = fs.readFileSync(coverPath).toString('base64');
      return `data:image/webp;base64,${b64}`;
    }
  } catch (e) {
    console.warn('[News API] Failed to load default news cover data URL:', e);
  }
  return null;
}

// POST /api/news (Admin: Create news and broadcast to Telegram)
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { title, content, image, tags, slug, source, rebroadcastTelegram } = req.body;
    
    if (!title || !content) {
      return res.status(400).json({ error: 'عنوان و متن خبر الزامی است' });
    }

    let finalImage = image || null;
    if (finalImage) {
      try {
        const webp = await optimizeImageToWebpDataUrl(finalImage, 800, 75);
        if (webp) finalImage = webp;
      } catch (e) {
        console.warn('[News API] WebP conversion failed, saving raw image:', e);
      }
    } else {
      finalImage = getDefaultNewsCoverDataUrl();
      console.log('[News] manual news without image, using default cover');
    }

    const isEducational = source === 'guide' || (typeof tags === 'string' && (tags.includes('آموزش') || tags.includes('مقالات آموزشی')));
    const postSource = isEducational ? 'guide' : (source === 'news' ? 'cron' : (source || 'manual'));
    const finalTags = normalizeTagsArray(tags, postSource);
    const tagsJson = JSON.stringify(finalTags);

    const finalSlug = (slug || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
      .replace(/^-+|-+$/g, '') || (postSource === 'guide' ? `guide-${Date.now()}` : `post-${Date.now()}`);

    const insertStmt = db.prepare('INSERT INTO news (title, content, image, tags, source, slug) VALUES (?, ?, ?, ?, ?, ?)');
    const info = insertStmt.run(title, content, finalImage, tagsJson, postSource, finalSlug);
    const newId = Number(info.lastInsertRowid);
    syncDatabase();
    clearSitemapCache();

    // Broadcast to Telegram Channel
    const channelId = process.env.TELEGRAM_CHANNEL_ID;
    if (rebroadcastTelegram !== false && bot && channelId) {
      try {
        await sendNewsToTelegram(channelId, bot, {
          id: newId,
          title,
          content,
          image: finalImage || ''
        });
      } catch (tgError) {
        console.error('[News API] Telegram broadcast failed:', tgError);
      }
    }

    res.json({ message: 'مطلب با موفقیت منتشر شد', id: newId, slug: finalSlug, source: postSource });
  } catch (error) {
    console.error('[News API] Error creating news:', error);
    res.status(500).json({ error: 'خطا در انتشار مطلب' });
  }
});

// PUT /api/news/:id (Admin: Edit news and optional rebroadcast)
router.put('/:id(\\d+)', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, image, tags, slug, source, rebroadcastTelegram, imageManuallyCleared } = req.body;

    if (!title || !content) {
      return res.status(400).json({ error: 'عنوان و متن خبر الزامی است' });
    }

    const existing = db.prepare('SELECT * FROM news WHERE id = ?').get(id) as any;
    if (!existing) {
      return res.status(404).json({ error: 'خبر پیدا نشد' });
    }

    const isEducational = source === 'guide' || (typeof tags === 'string' && (tags.includes('آموزش') || tags.includes('مقالات آموزشی')));
    const postSource = isEducational ? 'guide' : (source || existing.source || 'manual');
    const finalTags = normalizeTagsArray(tags !== undefined ? tags : existing.tags, postSource);
    const tagsJson = JSON.stringify(finalTags);

    let finalImage = image !== undefined ? (image || null) : existing.image;
    if (imageManuallyCleared === true) {
      finalImage = null;
    } else if (typeof image === 'string' && (image.startsWith('/api/news/') || image === '/default-news-cover.webp')) {
      finalImage = existing.image;
    } else if (finalImage && finalImage !== existing.image) {
      try {
        const webp = await optimizeImageToWebpDataUrl(finalImage, 800, 75);
        if (webp) finalImage = webp;
      } catch (e) {
        console.warn('[News API] WebP conversion failed on update, saving raw image:', e);
      }
    } else if (!finalImage) {
      finalImage = getDefaultNewsCoverDataUrl();
      console.log('[News] manual news without image, using default cover');
    }

    const finalSlug = (slug !== undefined ? slug : existing.slug) || (postSource === 'guide' ? `guide-${id}` : `post-${id}`);

    db.prepare('UPDATE news SET title = ?, content = ?, image = ?, tags = ?, source = ?, slug = ? WHERE id = ?')
      .run(title, content, finalImage, tagsJson, postSource, finalSlug, id);
    syncDatabase();
    clearSitemapCache();

    // Broadcast to Telegram Channel if requested
    const channelId = process.env.TELEGRAM_CHANNEL_ID;
    if (rebroadcastTelegram && bot && channelId) {
      try {
        await sendNewsToTelegram(channelId, bot, {
          id: Number(id),
          title,
          content,
          image: finalImage || ''
        });
      } catch (tgError) {
        console.error('[News API] Telegram broadcast failed upon edit:', tgError);
      }
    }

    res.json({ message: 'خبر با موفقیت ویرایش شد', id: Number(id) });
  } catch (error) {
    console.error('[News API] Error updating news:', error);
    res.status(500).json({ error: 'خطا در ویرایش خبر' });
  }
});

// DELETE /api/news/:id (Admin: Delete news)
router.delete('/:id(\\d+)', requireAuth, requireAdmin, (req, res) => {
  try {
    const { id } = req.params;
    db.prepare('DELETE FROM news WHERE id = ?').run(id);
    syncDatabase();
    clearSitemapCache();
    res.json({ message: 'خبر حذف شد' });
  } catch (error) {
    console.error('[News API] Error deleting news:', error);
    res.status(500).json({ error: 'خطا در حذف خبر' });
  }
});

export default router;
