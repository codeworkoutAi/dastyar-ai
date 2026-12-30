import { ChatPromptCTA } from '../../components/ChatPromptCTA';
import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { parseDbDate } from '../../lib/dateUtils';
import { Home, BookOpen, Clock, ChevronRight, ChevronLeft, Share2, Send, PenTool, MessageCircle, Search, CalendarDays, Hash, ChevronDown, Check, LayoutGrid, List, AlignJustify, LayoutDashboard, ShoppingBag } from 'lucide-react';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { Footer } from '../../components/Footer';
import { GlobalHeader } from '../../components/GlobalHeader';
import { setPageSeo } from '../../lib/seo';


interface NewsItem {
  id: number;
  title: string;
  content: string;
  readingMinutes?: number;
  image?: string;
  createdAt: string;
  tags?: string;
  slug?: string;
  source?: string;
  description?: string;
}

const getReadingTime = (text: string, readingMinutes?: number) => {
 if (readingMinutes && readingMinutes > 0) return `${readingMinutes} دقیقه`;
 const words = text.split(/\s+/).length;
 const minutes = Math.max(1, Math.ceil(words / 200));
 return `${minutes} دقیقه`;
};

// Parsing lives in lib/dateUtils so every surface treats DB timestamps (which are
// UTC with no offset marker) as UTC, instead of the engine silently reading them
// as local time and shifting every timestamp by the host UTC offset.

const formatDateTime = (dateString: string) => {
 const date = parseDbDate(dateString);
 const dDate = date.toLocaleDateString('fa-IR', { 
 timeZone: 'Asia/Tehran',
 year: 'numeric', 
 month: 'long', 
 day: 'numeric' 
 });
 const dTime = date.toLocaleTimeString('fa-IR', { 
 timeZone: 'Asia/Tehran',
 hour: '2-digit', 
 minute: '2-digit' 
 });
 return `${dDate}، ساعت ${dTime}`;
};

const formatDateOnly = (dateString: string) => {
 const date = parseDbDate(dateString);
 return date.toLocaleDateString('fa-IR', { 
 timeZone: 'Asia/Tehran',
 year: 'numeric', 
 month: 'long', 
 day: 'numeric' 
 });
};

export function Blog() {
 const { id } = useParams<{ id: string }>();
 const navigate = useNavigate();
 const [news, setNews] = useState<NewsItem[]>([]);
 const [loading, setLoading] = useState(true);
 const [selectedPost, setSelectedPost] = useState<NewsItem | null>(null);

 // Filters State
 const [searchQuery, setSearchQuery] = useState('');
 const [timeFilter, setTimeFilter] = useState<'all' | 'today' | 'week' | 'month' | 'year'>('all');
 const [selectedTag, setSelectedTag] = useState<string | null>(null);
 const [timeDropdownOpen, setTimeDropdownOpen] = useState(false);
 const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
 const [visibleCount, setVisibleCount] = useState(7);
 const [viewMode, setViewMode] = useState<'grid' | 'list' | 'compact'>('grid');

 // Reset pagination on filter change
 useEffect(() => {
 setVisibleCount(7);
 }, [searchQuery, timeFilter, selectedTag]);

 // Extract Unique Tags
 const extractedTags = Array.from(new Set(news.flatMap(item => {
 try {
 const parsed = JSON.parse(item.tags || '[]');
 if (Array.isArray(parsed)) return parsed.map(String).map(t => t.trim()).filter(Boolean);
 } catch {}
 return (item.tags || '').split(/[,،\n]+/).map(t => t.trim()).filter(Boolean);
 })));

 const priorityTags = ['مقالات آموزشی', 'آموزش', 'راهنما', 'اخبار'];
 const uniqueTags = Array.from(new Set([
 ...priorityTags.filter(t => extractedTags.includes(t)),
 ...extractedTags
 ]));

 // Filter Logic
 
  const isNewsPost = (item: NewsItem) => {
    // 1. Explicit guide / manual article source
    if (item.source === 'guide' || item.source === 'manual') return false;

    // 2. Educational / guide tags
    const raw = (item.tags || '').toLowerCase();
    if (
      raw.includes('آموزش') || 
      raw.includes('آموزشی') || 
      raw.includes('مقالات آموزشی') || 
      raw.includes('راهنما') || 
      raw.includes('guide') ||
      raw.includes('ترفند')
    ) {
      return false;
    }

    // 3. Cron automated news feed
    if (item.source === 'cron') return true;

    // 4. News tags
    try {
      const parsed = JSON.parse(item.tags || '[]');
      if (Array.isArray(parsed)) {
        if (parsed.some(t => typeof t === 'string' && (
          t.toLowerCase() === 'news' || 
          t.includes('اخبار') || 
          t.includes('خبر')
        ))) {
          return true;
        }
      }
    } catch {}

    if (raw.includes('اخبار') || raw.includes('خبر') || raw.includes('news')) {
      return true;
    }

    return false;
  };

  const filteredNews = news.filter(item => {
 // Search Filter
 if (searchQuery) {
 const query = searchQuery.toLowerCase();
 if (!item.title.toLowerCase().includes(query) && !item.content.toLowerCase().includes(query)) {
 return false;
 }
 }
 
 // Tag Filter
 if (selectedTag) {
 let itemTagsList: string[] = [];
 try {
 const parsed = JSON.parse(item.tags || '[]');
 if (Array.isArray(parsed)) itemTagsList = parsed.map(String).map(t => t.trim());
 } catch {}
 if (itemTagsList.length === 0) {
 itemTagsList = (item.tags || '').split(/[,،\n]+/).map(t => t.trim());
 }
 if (!itemTagsList.includes(selectedTag)) return false;
 }
 
 // Time Filter
 if (timeFilter !== 'all') {
 const itemDate = parseDbDate(item.createdAt);
 const now = new Date();
 
 if (timeFilter === 'today') {
 if (itemDate.toDateString() !== now.toDateString()) return false;
 } else if (timeFilter === 'week') {
 const weekAgo = new Date();
 weekAgo.setDate(now.getDate() - 7);
 if (itemDate < weekAgo) return false;
 } else if (timeFilter === 'month') {
 const monthAgo = new Date();
 monthAgo.setMonth(now.getMonth() - 1);
 if (itemDate < monthAgo) return false;
 } else if (timeFilter === 'year') {
 if (itemDate.getFullYear() !== now.getFullYear()) return false;
 }
 }
 
 return true;
 });

 const displayedNews = filteredNews.slice(0, visibleCount);

 useEffect(() => {
 let attempts = 0;
 let isMounted = true;

 const loadNews = () => {
 const listPromise = fetch('/api/news?summary=1').then(res => {
  if (!res.ok) throw new Error('خطا در دریافت اخبار');
  return res.json();
 });

 const detailPromise = id
  ? fetch(`/api/news/${encodeURIComponent(id)}`).then(res => (res.ok ? res.json() : null))
  : Promise.resolve(null);

 Promise.all([listPromise, detailPromise])
  .then(([data, detail]) => {
   if (!isMounted) return;
   if (Array.isArray(data)) {
    setNews(data);
   }
   if (id) {
    if (detail && detail.id) {
     setSelectedPost(detail);
    } else if (Array.isArray(data)) {
     const found = data.find(item => item.id.toString() === id || (item.slug && item.slug === id));
     setSelectedPost(found || null);
    } else {
     setSelectedPost(null);
    }
   } else {
    setSelectedPost(null);
   }
   setLoading(false);
  })
  .catch(err => {
 if (!isMounted) return;
 if (attempts < 2) {
 attempts++;
 setTimeout(loadNews, 1200);
 } else {
 console.error('Failed to load news', err);
 setLoading(false);
 }
 });
 };

 loadNews();

 return () => {
 isMounted = false;
 };
 }, [id]);

 useEffect(() => {
 if (selectedPost) {
 const cleanSnippet = selectedPost.description || (selectedPost.content || '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/^>\s*/gm, '')
  .replace(/[*_#`~\[\]()\-!>]/g, '')
  .replace(/\s+/g, ' ')
  .slice(0, 160)
  .trim();

 let postKeywords = 'هوش مصنوعی, اخبار فناوری';
 if (selectedPost.tags) {
 try {
 const parsed = JSON.parse(selectedPost.tags);
 if (Array.isArray(parsed) && parsed.length > 0) {
 postKeywords = parsed.join(', ');
 }
 } catch {}
 }

 const postCanonical = selectedPost.slug ? `${window.location.origin}/blog/${selectedPost.slug}` : `${window.location.origin}/blog/${selectedPost.id}`;

 setPageSeo({
 title: `${selectedPost.title} | Dastyar AI`,
 description: cleanSnippet || 'مقاله و خبر هوش مصنوعی در دستیار هوشمند',
 canonical: postCanonical,
 ogImage: selectedPost.image,
 ogType: 'article',
 schema: {
 '@context': 'https://schema.org',
 '@graph': [
 {
 '@type': 'BlogPosting',
 headline: selectedPost.title,
 description: cleanSnippet,
 image: selectedPost.image ? [selectedPost.image] : undefined,
 datePublished: selectedPost.createdAt,
 dateModified: selectedPost.createdAt,
 mainEntityOfPage: {
 '@type': 'WebPage',
 '@id': postCanonical
 },
 keywords: postKeywords,
 inLanguage: 'fa-IR',
 author: {
 '@type': 'Organization',
 name: selectedPost.source === 'manual' ? 'Dastyar AI Team' : 'دستیار هوشمند'
 },
 publisher: {
 '@type': 'Organization',
 name: 'دستیار هوشمند',
 logo: {
 '@type': 'ImageObject',
 url: `${window.location.origin}/pwa-512x512.png`
 }
 }
 },
 {
 '@type': 'BreadcrumbList',
 itemListElement: [
 { '@type': 'ListItem', position: 1, name: 'خانه', item: `${window.location.origin}/` },
 { '@type': 'ListItem', position: 2, name: 'مجله هوش مصنوعی', item: `${window.location.origin}/blog` },
 { '@type': 'ListItem', position: 3, name: selectedPost.title, item: postCanonical }
 ]
 }
 ]
 }
 });
 } else {
 setPageSeo({
 title: 'مجله اخبار و مقالات هوش مصنوعی | Dastyar AI',
 description: 'تازه‌ترین اخبار هوش مصنوعی، بررسی مدل‌های جدید زبان طبیعی، مقالات و آموزش‌های تخصصی هوش مصنوعی به زبان فارسی.',
 canonical: `${window.location.origin}/blog`,
 ogType: 'website',
 schema: {
 '@context': 'https://schema.org',
 '@graph': [
 {
 '@type': 'Blog',
 name: 'مجله و اخبار هوش مصنوعی دستیار هوشمند',
 description: 'تازه‌ترین اخبار و مقالات تخصصی هوش مصنوعی به زبان فارسی',
 url: `${window.location.origin}/blog`,
 inLanguage: 'fa-IR',
 publisher: {
 '@type': 'Organization',
 name: 'دستیار هوشمند',
 logo: {
 '@type': 'ImageObject',
 url: `${window.location.origin}/pwa-512x512.png`
 }
 }
 },
 {
 '@type': 'BreadcrumbList',
 itemListElement: [
 { '@type': 'ListItem', position: 1, name: 'خانه', item: `${window.location.origin}/` },
 { '@type': 'ListItem', position: 2, name: 'مجله هوش مصنوعی', item: `${window.location.origin}/blog` }
 ]
 }
 ]
 }
 });
 }
 }, [selectedPost]);

 const handleBack = () => {
 if (selectedPost) {
 setSelectedPost(null);
 if (id) navigate('/blog', { replace: true });
 window.scrollTo({ top: 0, behavior: 'smooth' });
 } else {
 navigate('/');
 }
 };

 const shareOnTelegram = () => {
 const url = encodeURIComponent(window.location.href);
 const text = encodeURIComponent(selectedPost?.title || 'مقاله هوش مصنوعی');
 window.open(`https://t.me/share/url?url=${url}&text=${text}`, '_blank');
 };

 const sharePost = () => {
 const url = encodeURIComponent(window.location.href);
 const text = encodeURIComponent(selectedPost?.title || 'مقاله هوش مصنوعی');
 if (navigator.share) {
 navigator.share({ title: decodeURIComponent(text), url: decodeURIComponent(url) }).catch(() => {});
 } else {
 navigator.clipboard?.writeText(window.location.href);
 }
 };

 return (
 <div className="flex flex-col min-h-screen clay-landing-bg transition-colors duration-300 font-sans">
 <GlobalHeader />

 <main className="flex-1 container mx-auto px-4 py-8 lg:py-12 max-w-5xl">
 
 {loading ? (
 <div className="flex items-center justify-center h-64">
 <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
 </div>
 ) : selectedPost ? (
 <article className="max-w-3xl mx-auto animate-fadeIn">
{selectedPost.image && (
  <div className="mb-8 w-full overflow-hidden rounded-card shadow-sm border border-[var(--card-border)] aspect-video">
  <img 
    loading="lazy" 
    decoding="async" 
    width={800}
    height={450}
    src={selectedPost.image} 
    alt={selectedPost.title} 
    onError={(e) => {
      e.currentTarget.src = '/default-news-cover.webp';
      e.currentTarget.onerror = null;
    }}
    className="w-full h-full object-cover"
  />
  </div>
  )}
 
 <div className="mb-8 text-right">
 <h1 className="type-h1 mb-4 clay-news-title">
              {selectedPost.title}
            </h1>
 
 <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-y border-[var(--card-border)]  type-secondary text-[#525d75] dark:text-[#9aa5bc]">
 <div className="flex flex-wrap items-center gap-4 md:gap-6">
 <div className="flex items-center gap-1.5">
 <PenTool size={16} className="text-emerald-600" />
 <span className="font-bold text-zinc-700 dark:text-zinc-300">هوش مصنوعی</span>
 </div>
 <div className="flex items-center gap-1.5">
 <Clock size={16} />
 <span>{formatDateTime(selectedPost.createdAt)}</span>
 </div>
 <div className="flex items-center gap-1.5">
 <BookOpen size={16} />
 <span>{getReadingTime(selectedPost.content, selectedPost.readingMinutes)}</span>
 </div>
 </div>
 
<div className="flex items-center gap-2">
<button onClick={shareOnTelegram} className="p-2 bg-[var(--color-accent-primary)]/10 text-[var(--color-accent-primary)] dark:bg-[var(--color-accent-primary)]/20 dark:text-[var(--color-accent-text)] rounded-badge hover:bg-[var(--color-accent-primary)]/20 dark:hover:bg-[var(--color-accent-primary)]/30 transition-colors">
<Send size={16} />
</button>
<button onClick={sharePost} className="p-2 clay-icon-btn rounded-badge text-[var(--color-text-muted)] dark:text-[var(--color-text-dim)] transition-colors">
<Share2 size={16} />
</button>
</div>
 </div>
 </div>
 
 <div className="font-reading prose prose-zinc dark:prose-invert max-w-none text-base text-zinc-700 dark:text-zinc-300 leading-relaxed
 prose-headings:font-bold prose-headings:tracking-tight prose-headings:font-display
 prose-h1:text-base md:prose-h1:text-lg 
 prose-h2:text-sm md:prose-h2:text-base 
 prose-h3:text-xs md:prose-h3:text-sm
 prose-p:mb-5 prose-a:text-emerald-600 dark:prose-a:text-emerald-400 prose-img:rounded-2xl">
 <MarkdownRenderer content={selectedPost.content} />
 </div>

 {/* Tags Section */}
 {selectedPost.tags && (
 <div className="mt-8 flex flex-wrap gap-2">
 {(() => {
 try {
 const parsedTags = JSON.parse(selectedPost.tags);
 if (Array.isArray(parsedTags)) {
 return parsedTags.map((tag, idx) => (
 <Link 
 key={idx} 
 to={`/blog/tag/${encodeURIComponent(tag)}`}
 style={{ borderRadius: "10px" }} className="px-3.5 py-1.5 clay-btn type-meta text-zinc-700 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-semibold transition-all border border-[var(--card-border)] "
 >
 #{tag}
 </Link>
 ));
 }
 } catch (e) {}
 return null;
 })()}
 </div>
 )}

 <ChatPromptCTA prompt={`درباره «${selectedPost.title}» بیشتر توضیح بده و نکات کلیدی آن را بگو.`} className="mt-8 mb-6" />

      {/* Contextual Related Products Box - Blog to Store Link Machine */}
      <div className="mt-8 p-5 sm:p-6 rounded-3xl clay-card-thick border border-[var(--card-border)] shadow-md">
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--card-border)]/60">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[var(--color-accent-primary)]" />
            <h3 className="text-sm sm:text-base font-black text-[var(--text-main)]">
              ابزارها و اکانت‌های هوش مصنوعی مرتبط در فروشگاه
            </h3>
          </div>
          <Link
            to="/store"
            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
          >
            <span>مشاهده همه محصولات</span>
            <ChevronLeft size={13} />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              id: 29,
              slug: 'خرید-اکانت-قانونی-gemini-pro-و-gemini-advanced-فول-اختصاصی',
              title: 'اکانت اختصاصی Gemini Pro و Advanced',
              badge: 'فول اختصاصی',
              price: '۷۹۹,۰۰۰ تومان',
              desc: 'دسترسی نامحدود، پردازش اسناد و ویدیو'
            },
            {
              id: 30,
              slug: 'خرید-اکانت-قانونی-chatgpt-plus-اختصاصی-با-کردیت-codex',
              title: 'اکانت قانونی ChatGPT Plus (کردیت CODEX)',
              badge: 'ویژه برنامه‌نویسی',
              price: '۷۹۹,۰۰۰ تومان',
              desc: 'تحلیل داده، کدنویسی و پاسخگویی آنی'
            },
            {
              id: 32,
              slug: 'کردیت-اختصاصی-claude-و-gpt-ویژه-api-ادیتورها-و-n8n',
              title: 'کردیت اختصاصی Claude و GPT (API)',
              badge: 'ویژه توسعه‌دهندگان',
              price: '۹۹۹,۰۰۰ تومان',
              desc: 'اتصال به ادیتورها، Cursor و VS Code'
            }
          ].map((prod) => (
            <Link
              key={prod.id}
              to={`/store/product/${prod.id}/${prod.slug}`}
              className="p-3.5 rounded-2xl clay-card border border-[var(--card-border)] flex flex-col justify-between hover:scale-[1.02] transition-transform group"
            >
              <div>
                <span className="inline-block text-[10px] px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-bold mb-1.5">
                  {prod.badge}
                </span>
                <h4 className="text-xs font-bold text-[var(--text-main)] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-snug line-clamp-2 mb-1">
                  {prod.title}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mb-3">
                  {prod.desc}
                </p>
              </div>
              <div className="pt-2 border-t border-[var(--card-border)]/40 flex items-center justify-between">
                <span className="text-xs font-black text-[var(--color-accent-primary)] font-price">
                  {prod.price}
                </span>
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5 group-hover:-translate-x-1 transition-transform">
                  <span>خرید</span>
                  <ChevronLeft size={12} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* CTA Banner */}
  <div className="mt-12 p-6 md:p-8 rounded-[32px] bg-gradient-to-br from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 flex flex-col md:flex-row items-center justify-between gap-6 backdrop-blur-sm shadow-sm group">
  <div className="flex-1 w-full">
  <h3 className="type-h4 type-h4 font-bold text-zinc-900 dark:text-white mb-2">
  سوالی درباره این خبر دارید؟
  </h3>
  <p className="type-secondary text-[#525d75] dark:text-[#9aa5bc] mb-4">
  برای درک بهتر مفاهیم تخصصی این مقاله، با دستیار هوشمند ما گفتگو کنید!
  </p>
  <div className="flex flex-wrap items-center gap-2">
  {[
    'خلاصه ۳ خطی این خبر',
    'تحلیل این خبر به زبان ساده',
    'آینده این فناوری چیه؟'
  ].map((chip, idx) => (
    <button 
      key={idx}
      type="button"
      onClick={() => {
        window.dispatchEvent(new CustomEvent('open-advisor-widget', {
          detail: { prompt: `${chip}: ${selectedPost.title}\nلینک مقاله: ${window.location.href}` }
        }));
      }}
      className="px-4 py-2 rounded-xl type-badge font-semibold bg-white/60 dark:bg-zinc-800/60 border border-[var(--card-border)] hover:bg-emerald-50 dark:hover:bg-emerald-900/30 hover:border-emerald-500/30 text-[#525d75] dark:text-[#9aa5bc] hover:text-emerald-600 dark:hover:text-emerald-400 transition-all duration-300 cursor-pointer"
    >
      {chip}
    </button>
  ))}
  </div>
  </div>
  <button 
    type="button"
    onClick={() => {
      window.dispatchEvent(new CustomEvent('open-advisor-widget', {
        detail: { prompt: `درباره این خبر به من اطلاعات بیشتری بده: ${selectedPost.title}\nلینک مقاله: ${window.location.href}` }
      }));
    }}
    className="shrink-0 flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-all shadow-md hover:-translate-y-0.5 w-full md:w-auto justify-center cursor-pointer"
  >
    <MessageCircle className="w-5 h-5" />
    گفتگو با مشاور هوشمند
  </button>
  </div>
  </article>
 ) : (
 <div className="space-y-8 animate-fadeIn">
 {/* Minimalist Inline Filter Toolbar */}
 <div style={{ borderRadius: "16px" }} className="flex flex-col md:flex-row items-center gap-3 clay-card-thick p-3 border border-[var(--card-border)] backdrop-blur-md mb-8 w-full max-w-4xl mx-auto relative z-30 shadow-sm">
 
 {/* Search Bar - Flex 1 to take remaining space */}
 <div style={{ borderRadius: "12px" }} className="relative flex-1 w-full clay-surface-inset flex items-center px-3">
 <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
 <Search className="h-4 w-4 text-zinc-400" />
 </div>
 <input
 type="text"
 id="searchQuery"
 name="search"
 placeholder="جستجو در اخبار..."
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className="block w-full bg-transparent border-none py-2 pr-9 pl-4 type-secondary text-zinc-900 dark:text-zinc-100 focus:ring-0 focus:outline-none outline-none placeholder-zinc-500"
 />
 </div>

 <div className="h-px w-full md:h-8 md:w-px clay-btn-thick hidden md:block"></div>

 {/* View Mode Toggle */}
 <div style={{ borderRadius: "12px" }} className="flex items-center clay-surface p-1 shrink-0 border border-[var(--card-border)] ">
 <button
 onClick={() => setViewMode('grid')}
 className={`p-1.5 rounded-lg transition-all ${viewMode === 'grid' ? 'clay-card text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-zinc-400 hover:text-[#525d75] dark:hover:text-zinc-300'}`}
 title="نمایش شبکه‌ای"
 >
 <LayoutGrid size={18} />
 </button>
 <button
 onClick={() => setViewMode('list')}
 className={`p-1.5 rounded-lg transition-all ${viewMode === 'list' ? 'clay-card text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-zinc-400 hover:text-[#525d75] dark:hover:text-zinc-300'}`}
 title="نمایش لیستی"
 >
 <List size={18} />
 </button>
 <button
 onClick={() => setViewMode('compact')}
 className={`p-1.5 rounded-lg transition-all ${viewMode === 'compact' ? 'clay-card text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-zinc-400 hover:text-[#525d75] dark:hover:text-zinc-300'}`}
 title="نمایش فشرده"
 >
 <AlignJustify size={18} />
 </button>
 </div>

 <div className="h-px w-full md:h-8 md:w-px clay-btn-thick hidden md:block"></div>

 <div className="flex items-center gap-3 w-full md:w-auto shrink-0 justify-end relative">
 
 {/* Time Filter Dropdown */}
 <div className="relative">
 <button 
                  onClick={() => {
                    setTimeDropdownOpen(!timeDropdownOpen);
                    setTagDropdownOpen(false);
                  }}
                  style={{ borderRadius: "10px" }} className={`flex items-center gap-2 px-3.5 py-2 type-meta font-semibold transition-all cursor-pointer ${timeFilter !== 'all' ? 'clay-btn bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' : 'clay-btn text-zinc-700 dark:text-zinc-300'}`}
 >
 <CalendarDays size={16} />
 <span>{
 timeFilter === 'all' ? 'زمان' : 
 timeFilter === 'today' ? 'امروز' : 
 timeFilter === 'week' ? 'این هفته' : 
 timeFilter === 'month' ? 'این ماه' : 'امسال'
 }</span>
 <ChevronDown size={14} className={`transition-transform ${timeDropdownOpen ? 'rotate-180' : ''}`} />
 </button>

 {timeDropdownOpen && (
 <div className="absolute top-full right-0 mt-2 w-48 clay-card-thick rounded-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2">
 {[
 { id: 'all', label: 'همه زمان‌ها' },
 { id: 'today', label: 'امروز' },
 { id: 'week', label: 'این هفته' },
 { id: 'month', label: 'این ماه' },
 { id: 'year', label: 'امسال' }
 ].map(tab => (
 <button
 key={tab.id}
 onClick={() => {
 setTimeFilter(tab.id as any);
 setTimeDropdownOpen(false);
 }}
 className="w-full text-right px-4 py-2.5 type-secondary flex items-center justify-between hover:clay-surface dark:hover:bg-zinc-800/50 transition-colors"
 >
 <span className={timeFilter === tab.id ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-zinc-700 dark:text-zinc-300'}>{tab.label}</span>
 {timeFilter === tab.id && <Check size={16} className="text-emerald-600 dark:text-emerald-400" />}
 </button>
 ))}
 </div>
 )}
 </div>

 {/* Tag Filter Dropdown */}
 {uniqueTags.length > 0 && (
 <div className="relative">
 <button 
                  onClick={() => {
                    setTagDropdownOpen(!tagDropdownOpen);
                    setTimeDropdownOpen(false);
                  }}
                  style={{ borderRadius: "10px" }} className={`flex items-center gap-2 px-3.5 py-2 type-meta font-semibold transition-all cursor-pointer ${selectedTag ? 'clay-btn bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' : 'clay-btn text-zinc-700 dark:text-zinc-300'}`}
 >
 <Hash size={16} />
 <span>{selectedTag ? `#${selectedTag.substring(0, 10)}${selectedTag.length > 10 ? '...' : ''}` : 'برچسب‌ها'}</span>
 <ChevronDown size={14} className={`transition-transform ${tagDropdownOpen ? 'rotate-180' : ''}`} />
 </button>

 {tagDropdownOpen && (
 <div className="absolute top-full left-0 md:right-0 md:left-auto mt-2 w-56 clay-card-thick rounded-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 max-h-64 overflow-y-auto custom-scrollbar">
 <button
 onClick={() => {
 setSelectedTag(null);
 setTagDropdownOpen(false);
 }}
 className="w-full text-right px-4 py-2.5 type-secondary flex items-center justify-between hover:clay-surface dark:hover:bg-zinc-800/50 transition-colors border-b border-[var(--card-border)] "
 >
 <span className={!selectedTag ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-zinc-700 dark:text-zinc-300'}>همه برچسب‌ها</span>
 {!selectedTag && <Check size={16} className="text-emerald-600 dark:text-emerald-400" />}
 </button>
 {uniqueTags.map((tag, idx) => (
 <button
 key={idx}
 onClick={() => {
 setSelectedTag(tag);
 setTagDropdownOpen(false);
 }}
 className="w-full text-right px-4 py-2.5 type-secondary flex items-center justify-between hover:clay-surface dark:hover:bg-zinc-800/50 transition-colors"
 >
 <span className={selectedTag === tag ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-zinc-700 dark:text-zinc-300'}>#{tag}</span>
 {selectedTag === tag && <Check size={16} className="text-emerald-600 dark:text-emerald-400" />}
 </button>
 ))}
 </div>
 )}
 </div>
 )}
 
 </div>
 </div>

 {/* Results */}
  {displayedNews.length > 0 ? (
    <div className="space-y-12 animate-fadeIn">
      {(() => {
        const guideArticles = filteredNews.filter(item => !isNewsPost(item));
        const newsArticles = filteredNews.filter(item => isNewsPost(item)).slice(0, visibleCount);

        const renderCard = (item: NewsItem) => (
          <Link 
            key={item.id}
            to={item.slug ? `/blog/${item.slug}` : `/blog/${item.id}`}
            onClick={() => {
              setSelectedPost(item);
              navigate(item.slug ? `/blog/${item.slug}` : `/blog/${item.id}`);
            }}
            className={`group cursor-pointer clay-card-thick hover:clay-card-elevated hover:-translate-y-2 transition-all duration-300 overflow-hidden ${
              viewMode === 'grid' ? 'flex flex-col rounded-[28px]' : 
              viewMode === 'list' ? 'flex flex-col sm:flex-row rounded-[28px]' : 
              'flex flex-col sm:flex-row items-center p-4 md:p-5 rounded-2xl hover:-translate-y-1'
            }`}
          >
            {viewMode !== 'compact' && (
              <div className={
                viewMode === 'grid' ? "aspect-[16/9] w-full overflow-hidden relative shrink-0" : "aspect-video sm:aspect-square sm:w-48 overflow-hidden relative shrink-0"
              }>
                {item.image ? (
                  <img 
                    loading="lazy" 
                    decoding="async" 
                    width={800}
                    height={450}
                    src={item.image} 
                    alt={item.title} 
                    onError={(e) => {
                      e.currentTarget.src = '/default-news-cover.webp';
                      e.currentTarget.onerror = null;
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-emerald-100 to-teal-50 dark:from-emerald-950/30 dark:to-teal-900/30 flex items-center justify-center">
                    <BookOpen size={48} className="text-emerald-600/30" />
                  </div>
                )}
              </div>
            )}
            
            <div className={
              viewMode === 'compact' ? "flex-1 flex flex-col sm:flex-row sm:items-center justify-between w-full gap-4" : "p-5 sm:p-6 flex-1 flex flex-col justify-between"
            }>
              <div className={viewMode === 'compact' ? "flex-1" : ""}>
                <div className="flex items-center gap-2 mb-2">
                  {!isNewsPost(item) ? (
                    <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 px-2.5 py-0.5 rounded-full border border-indigo-500/20">
                      📚 مقالات آموزشی
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2.5 py-0.5 rounded-full border border-blue-500/20">
                      📰 خبر هوش مصنوعی
                    </span>
                  )}
                </div>
                <h3 className={`clay-news-title transition-all ${
                  viewMode === 'compact' ? 'type-h4 mb-1' : 'type-card-title mb-2'
                }`} title={item.title}>
                  {item.title}
                </h3>
                
                {viewMode !== 'compact' && (
                  <p className="text-[#525d75] dark:text-[#9aa5bc] mb-3 line-clamp-3 type-secondary">
                    {item.content.replace(/[*_#`\[\]]/g, '').substring(0, 220)}...
                  </p>
                )}
              </div>

              <div className={`flex items-center gap-4 text-zinc-400 font-medium type-meta ${
                viewMode === 'compact' ? 'shrink-0' : 'mt-auto'
              }`}>
                <div className="flex items-center gap-1.5">
                  <Clock size={14} />
                  <span>{formatDateOnly(item.createdAt)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <BookOpen size={14} />
                  <span>{getReadingTime(item.content, item.readingMinutes)}</span>
                </div>
              </div>
            </div>
          </Link>
        );

        return (
          <>
            {/* بخش اول: مقالات و راهنماها */}
            <section aria-label="مقالات و راهنماها">
              <div className="flex items-center gap-2.5 mb-6">
                <span className="w-2.5 h-6 bg-blue-600 rounded-full" />
                <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white" style={{ fontFamily: "'Estedad', sans-serif" }}>
                  مقالات و راهنماها
                </h2>
              </div>

              {guideArticles.length > 0 ? (
                <div className="space-y-8">
                  {/* Featured Article */}
                  <Link 
                    to={guideArticles[0].slug ? `/blog/${guideArticles[0].slug}` : `/blog/${guideArticles[0].id}`}
                    onClick={() => {
                      setSelectedPost(guideArticles[0]);
                      navigate(guideArticles[0].slug ? `/blog/${guideArticles[0].slug}` : `/blog/${guideArticles[0].id}`);
                    }}
                    className="group cursor-pointer clay-card-elevated rounded-[32px] overflow-hidden hover:-translate-y-1.5 transition-all duration-300 flex flex-col md:flex-row"
                  >
                    {guideArticles[0].image ? (
                      <div className="w-full md:w-1/2 aspect-square md:aspect-auto overflow-hidden relative">
                        <img 
                          loading="lazy" 
                          decoding="async" 
                          width={800}
                          height={450}
                          src={guideArticles[0].image} 
                          alt={guideArticles[0].title} 
                          onError={(e) => {
                            e.currentTarget.src = '/default-news-cover.webp';
                            e.currentTarget.onerror = null;
                          }}
                          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                      </div>
                    ) : (
                      <div className="w-full md:w-1/2 aspect-square md:aspect-auto bg-gradient-to-br from-emerald-100 to-teal-50 dark:from-emerald-950/30 dark:to-teal-900/30 flex items-center justify-center">
                        <BookOpen size={64} className="text-emerald-600/30" />
                      </div>
                    )}
                    
                    <div className="p-6 md:p-8 w-full md:w-1/2 flex flex-col justify-center">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 px-3 py-1 rounded-full border border-indigo-500/20">
                          📚 مقاله ویژه آموزشی و راهنما
                        </span>
                      </div>
                      <h3 className="type-h2 mb-4 clay-news-title">
                        {guideArticles[0].title}
                      </h3>
                      <p className="text-[#525d75] dark:text-[#9aa5bc] mb-4 line-clamp-3 type-secondary">
                        {guideArticles[0].content.replace(/[*_#`\[\]]/g, '').substring(0, 200)}...
                      </p>
                      <div className="flex items-center gap-4 text-zinc-400 type-meta mt-auto font-medium">
                        <div className="flex items-center gap-1.5">
                          <Clock size={15} />
                          <span>{formatDateTime(guideArticles[0].createdAt)}</span>
                        </div>
                      </div>
                    </div>
                  </Link>

                  {guideArticles.length > 1 && (
                    <div className={viewMode === 'grid' ? "grid grid-cols-1 md:grid-cols-2 gap-8" : "flex flex-col gap-4 md:gap-6"}>
                      {guideArticles.slice(1).map(renderCard)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="clay-card p-6 rounded-2xl text-center text-[#525d75] dark:text-[#9aa5bc]">
                  در حال حاضر مقاله‌ای در این بخش منتشر نشده است.
                </div>
              )}
            </section>

            {/* بخش دوم: اخبار هوش مصنوعی */}
            <section aria-label="اخبار هوش مصنوعی" className="pt-8 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-6 bg-emerald-600 rounded-full" />
                  <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white" style={{ fontFamily: "'Estedad', sans-serif" }}>
                    اخبار هوش مصنوعی
                  </h2>
                </div>
                <Link
                  to="/blog/news"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <span>مشاهده همه اخبار</span>
                  <ChevronRight className="w-4 h-4 rotate-180" />
                </Link>
              </div>

              {newsArticles.length > 0 ? (
                <div className={viewMode === 'grid' ? "grid grid-cols-1 md:grid-cols-2 gap-8" : "flex flex-col gap-4 md:gap-6"}>
                  {newsArticles.map(renderCard)}
                </div>
              ) : (
                <div className="clay-card p-6 rounded-2xl text-center text-[#525d75] dark:text-[#9aa5bc]">
                  خبری با برچسب اخبار یافت نشد.
                </div>
              )}
            </section>
          </>
        );
      })()}

      {/* Load More Button */}
      {visibleCount < filteredNews.length ? (
        <div className="flex justify-center pt-8">
          <button
            onClick={() => setVisibleCount(prev => prev + 6)}
            className="px-8 py-3.5 clay-btn text-emerald-600 dark:text-emerald-400 font-bold rounded-2xl transition-all shadow-sm active:scale-95 flex items-center gap-2 cursor-pointer"
          >
            مشاهده مقالات بیشتر
            <ChevronDown size={18} />
          </button>
        </div>
      ) : displayedNews.length > 0 && (
        <div className="flex justify-center pt-8 pb-4">
          <p className="type-secondary text-zinc-400 dark:text-[#525d75] clay-subcard px-6 py-2 rounded-full">
            شما تمام مطالب را خواندید! 🎉
          </p>
        </div>
      )}
    </div>
  ) : (
    <div className="flex flex-col items-center justify-center h-[40vh] opacity-70 clay-card rounded-3xl border border-[var(--card-border)] backdrop-blur-sm">
      <div className="w-20 h-20 rounded-full clay-btn-thick flex items-center justify-center mb-6">
        <Search size={32} className="text-zinc-400" />
      </div>
      <h2 className="type-h2 mb-2">نتیجه‌ای یافت نشد</h2>
      <p className="text-[#525d75]">مقاله‌ای با این مشخصات پیدا نکردیم.</p>
      <button 
        onClick={() => {
          setSearchQuery('');
          setTimeFilter('all');
          setSelectedTag(null);
        }}
        className="mt-4 px-6 py-2 clay-btn-thick hover:bg-zinc-300 dark:hover:bg-zinc-700 type-secondary font-bold rounded-xl transition-colors"
      >
        پاک کردن فیلترها
      </button>
    </div>
  )}
  {/* End Results */}
      </div>
    )}
  </main>
 <Footer />
 </div>
 );
}
