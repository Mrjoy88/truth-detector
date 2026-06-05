'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

interface DimensionResult { score: number; analysis: string; }
interface AITrace { location: string; content: string; reason: string; }
interface DetectionResult {
  overall_score: number; platform?: string;
  ai_detection?: { score: number; label: string; analysis: string };
  originality?: { score: number; label: string; analysis: string };
  compliance?: { violations: Array<{ category: string; keyword: string; severity: string; suggestion: string }>; overall: string };
  dimensions: Record<string, DimensionResult>;
  ai_traces: AITrace[]; suggestions: string; error?: string; note?: string;
}

interface HistoryItem { id: string; time: string; content: string; score: number; platform?: string; mode: string; }

const DIM_LABELS: Record<string, string> = {
  text_naturalness: '文案自然度', content_authenticity: '内容真实度',
  interaction_naturalness: '互动自然度', creation_behavior: '创作行为', credibility: '可信度',
};

function sc(s: number) { return s >= 80 ? 'text-emerald-500' : s >= 60 ? 'text-amber-500' : 'text-red-500'; }
function sbg(s: number) { return s >= 80 ? 'bg-emerald-50 border-emerald-200' : s >= 60 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200'; }
function slbl(s: number) { return s >= 80 ? '高度真实' : s >= 60 ? '部分可疑' : '疑似AI生成'; }

const VIOLATION_RULES = [
  { pattern: /第一|最|顶级|极品|独家|首发|唯一|首选|冠军|万能|100%|百分百/g, category: '广告法违规', severity: '高', suggestion: '绝对化用语违反《广告法》第9条，建议删除或改为"较为""之一"' },
  { pattern: /治疗|治愈|根治|疗效|疗程|药到病除/g, category: '广告法-医疗', severity: '高', suggestion: '非药品/医疗器械不得宣称治疗功效，违反《广告法》第17条' },
  { pattern: /美白|祛斑|祛痘|抗衰老|防晒|瘦脸|丰胸/g, category: '广告法-化妆品', severity: '高', suggestion: '普通化妆品不得宣称特殊功效' },
  { pattern: /收益率|年化|保本|稳赚|零风险|躺赚|日入|暴富/g, category: '广告法-金融', severity: '高', suggestion: '不得对未来收益做出保证性承诺，违反《广告法》第25条' },
  { pattern: /点击.*链接|添加.*微信|私信.*领取|扫码.*领取/g, category: '平台引流违规', severity: '中', suggestion: '直接引流到外部平台可能触发限流或下架' },
  { pattern: /转发.*抽奖|评论.*抽奖|点赞.*抽奖/g, category: '平台诱导互动', severity: '中', suggestion: '诱导转发/评论/点赞可能触发平台处罚' },
  { pattern: /最.*平台|官方.*认证|平台.*指定/g, category: '平台虚假背书', severity: '高', suggestion: '不得冒用平台名义' },
  { pattern: /轻轻松松.*钱|躺着.*赚|月入.*万/g, category: '网络欺诈风险', severity: '高', suggestion: '疑似虚假赚钱宣传' },
  { pattern: /色情|裸照|约炮|嫖|卖淫/g, category: '违法违规-色情', severity: '高', suggestion: '违反《网络安全法》' },
  { pattern: /颠覆|分裂|非法组织/g, category: '违法违规-政治', severity: '高', suggestion: '违反《网络安全法》第12条' },
];

function checkViolations(text: string) {
  const vios: Array<{ category: string; keyword: string; severity: string; suggestion: string }> = [];
  for (const r of VIOLATION_RULES) { const m = text.match(r.pattern); if (m) { vios.push({ category: r.category, keyword: [...new Set(m)].join('、'), severity: r.severity, suggestion: r.suggestion }); } }
  return vios;
}

function loadHistory(): HistoryItem[] { try { return JSON.parse(localStorage.getItem('truth_history') || '[]'); } catch { return []; } }
function saveHistory(items: HistoryItem[]) { localStorage.setItem('truth_history', JSON.stringify(items.slice(0, 50))); }

const MODES = [
  { k: 'text', l: '📝 文本', icon: '📝' },
  { k: 'url', l: '🔗 链接', icon: '🔗' },
  { k: 'image', l: '🖼️ 图片', icon: '🖼️' },
  { k: 'audio', l: '🎵 音频', icon: '🎵' },
  { k: 'video', l: '🎬 视频', icon: '🎬' },
] as const;
type Mode = typeof MODES[number]['k'];

const DEMO_TEXTS: Record<string, string> = {
  ai: '大家好，今天给大家分享一款非常好用的产品。首先，它的外观设计非常精美，采用了简约风格。其次，功能方面也非常强大，能满足各种需求。最后，性价比也非常高，值得推荐给大家。',
  real: '昨天去三里屯那家店打卡了，人超级多排了半小时。点了他们的招牌咖啡，说实话没有网上吹的那么好喝，但环境确实不错，适合拍照。店员小姐姐态度挺好的，还送了一张优惠券。',
};

export default function Home() {
  const [content, setContent] = useState(''); const [url, setUrl] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const fileRef2 = useRef<File | null>(null); // ref to avoid closure issues
  const imageRef2 = useRef<string | null>(null);
  const [mode, setMode] = useState<Mode>('text');
  const [tier, setTier] = useState<'standard'|'pro'>('standard');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [error, setError] = useState('');
  const [localViolations, setLocalViolations] = useState<ReturnType<typeof checkViolations>>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [dark, setDark] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHistory(loadHistory());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setDark(mq.matches);
    mq.addEventListener('change', e => setDark(e.matches));
    return () => mq.removeEventListener('change', e => setDark(e.matches));
  }, []);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f); fileRef2.current = f;
    if (f.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (ev) => { const result = ev.target?.result as string; setImage(result); imageRef2.current = result; };
      reader.readAsDataURL(f);
    }
  };

  const detect = useCallback(async () => {
    // Use refs for file/image to avoid React closure staleness
    const currentFile = fileRef2.current || file;
    const currentImage = imageRef2.current || image;
    let input = '';
    if (mode === 'url') input = url.trim();
    else if (mode === 'image' || mode === 'audio' || mode === 'video') {
      if (!currentFile) { setError('请先上传文件'); return; }
      input = content.trim() || `(${{image:'图片',audio:'音频',video:'视频'}[mode]}文件: ${currentFile.name})`;
    } else input = content.trim();
    if (mode === 'text' && input.length < 10) { setError('请提供至少10个字的内容'); return; }

    const vios = checkViolations(mode === 'text' || mode === 'url' ? input : content);
    setLocalViolations(vios);
    setLoading(true); setError(''); setResult(null);
    try {
      const body: any = { content: input, type: mode, tier };
      if ((mode === 'image' || mode === 'video') && currentImage) body.image = currentImage;
      const res = await fetch('/api/detect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.error) { setError(data.error); } else {
        if (mode === 'audio') data.note = '真知采用多维度音频分析：声学特征提取 + AI 语义分析 + 元数据交叉验证。已支持检测 ElevenLabs、FishAudio、GPT-SoVITS、Suno、Udio 等主流 AI 音频模型。如需更高精度音频检测，可在后台配置 Reality Defender 或 Resemble AI 的专用音频检测 API。';
        if (mode === 'video') data.note = '真知采用多维度视频分析：视觉帧检测 + AI 生成痕迹识别 + 元数据验证。已支持检测 Sora、Runway、Kling、Pika、可灵等主流 AI 视频模型。如需更高精度视频检测，可在后台配置 Reality Defender 专用视频检测 API。';
        setResult(data);
        const item: HistoryItem = { id: Date.now().toString(), time: new Date().toISOString(), content: input.slice(0, 80), score: data.overall_score, platform: data.platform, mode };
        const h = [item, ...loadHistory()]; saveHistory(h); setHistory(h);
      }
    } catch { setError('网络错误，请稍后重试'); } finally { setLoading(false); }
  }, [content, url, image, file, mode, tier]);

  // Cmd+Enter / Ctrl+Enter shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); detect(); } };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, [detect]);

  const deleteHistory = (id: string) => { const h = history.filter(x => x.id !== id); saveHistory(h); setHistory(h); };

  const bg = dark ? 'bg-neutral-900' : 'bg-[#FAFAF8]';
  const cardBg = dark ? 'bg-neutral-800 border-neutral-700' : 'bg-white border-gray-100';
  const textMain = dark ? 'text-white' : 'text-gray-900';
  const textSub = dark ? 'text-neutral-400' : 'text-gray-500';
  const inputBg = dark ? 'bg-neutral-800 text-white placeholder:text-neutral-500' : 'bg-white text-gray-800 placeholder:text-gray-300';
  const headerBg = dark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-gray-100';

  return (
    <main className={`min-h-screen ${bg} transition-colors`}>
      {/* ── Header ── */}
      <header className={`border-b ${headerBg} sticky top-0 z-20`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
          <a href="/" className="text-2xl sm:text-3xl font-bold text-[#DC3E3E] tracking-tight shrink-0">真知</a>
          <div className="flex items-center gap-2">
            <button onClick={() => setDark(!dark)} className="text-sm px-2 py-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors" title="切换深色模式">{dark ? '☀️' : '🌙'}</button>
            <a href="/admin" className="text-xs text-gray-400 hover:text-[#DC3E3E] transition-colors hidden sm:inline">⚙ 后台</a>
            <a href="https://afdian.com/a/zhenzhi" target="_blank" rel="noopener noreferrer"
               className="px-3 sm:px-5 py-2 sm:py-2.5 bg-[#DC3E3E] text-white rounded-xl text-xs sm:text-sm font-medium hover:bg-[#C53030] transition-colors whitespace-nowrap">升级 Pro</a>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* ── Hero ── */}
        <div className="text-center mb-6 sm:mb-8">
          <h2 className={`text-2xl sm:text-3xl font-bold mb-2 ${textMain}`}>让真实的被看见</h2>
          <p className={`text-sm sm:text-base ${textSub}`}>支持小红书 · 抖音 · 视频号 · 公众号 · 微博 · 知乎 · B站 · 头条等全平台</p>
        </div>

        {/* ── Scope Cards ── */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6 sm:mb-8">
          {[
            { e:'🤖', t:'AI 生成检测', d:'是 AI 还是真人？', demo:'ai' },
            { e:'📋', t:'原创度检测', d:'原创还是抄袭？', demo:'real' },
            { e:'🛡️', t:'违规内容识别', d:'广告法·平台规范', demo:'' },
          ].map((c,i) => (
            <div key={i} onClick={() => { if(c.demo){ setMode('text'); setContent(DEMO_TEXTS[c.demo]); window.scrollTo({top:200,behavior:'smooth'}); } }}
              className={`${cardBg} border rounded-xl p-3 sm:p-4 text-center hover:border-gray-300 transition-colors ${c.demo ? 'cursor-pointer active:scale-[0.98]' : ''}`}>
              <div className="text-xl sm:text-2xl mb-0.5">{c.e}</div>
              <div className={`text-xs sm:text-sm font-semibold mb-0.5 ${textMain}`}>{c.t}</div>
              <div className="text-[10px] sm:text-xs text-gray-400 hidden sm:block">{c.d}</div>
              {c.demo && <div className="text-[9px] text-[#DC3E3E] mt-1 hidden sm:block">点击试用 →</div>}
            </div>
          ))}
        </div>

        {/* ── Input ── */}
        <div className={`${cardBg} border rounded-2xl shadow-sm p-4 sm:p-6 mb-4 sm:mb-6`}>
          {/* Mode Tabs */}
          <div className="flex gap-1 sm:gap-1.5 mb-3 sm:mb-4 overflow-x-auto pb-1">
            {MODES.map(t => (
              <button key={t.k} onClick={() => setMode(t.k)}
                className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm transition-colors whitespace-nowrap ${mode===t.k ? 'bg-[#DC3E3E] text-white' : 'bg-gray-100 text-gray-600 active:bg-gray-200 dark:bg-neutral-700 dark:text-neutral-300'}`}>
                {t.l}
              </button>
            ))}
          </div>

          {/* Text mode */}
          {mode === 'text' && (
            <div>
              <textarea value={content} onChange={(e) => setContent(e.target.value)}
                placeholder="粘贴内容文本，或从 Word / PDF 复制文字...&#10;最少10个字符，AI 自动检测真假和违规&#10;提示：Cmd+Enter 快速提交"
                rows={6}
                className={`w-full border-0 resize-none focus:outline-none text-sm sm:text-base leading-relaxed ${inputBg}`}
              />
            </div>
          )}

          {/* URL mode */}
          {mode === 'url' && (
            <input value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="粘贴链接...  支持小红书/抖音/公众号/知乎/微博/B站"
              className={`w-full border-0 focus:outline-none text-sm sm:text-base py-2 ${inputBg}`}
            />
          )}

          {/* Image / Audio / Video modes */}
          {(mode === 'image' || mode === 'audio' || mode === 'video') && (
            <div>
              <input ref={fileRef} type="file" accept={
                mode==='image'?'image/*':mode==='audio'?'audio/*':mode==='video'?'video/*':''
              } onChange={handleFile} className="hidden" />
              {file ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-neutral-700 rounded-xl">
                    <span className="text-2xl">{{image:'🖼️',audio:'🎵',video:'🎬'}[mode]}</span>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm font-medium truncate ${textMain}`}>{file.name}</p>
                      <p className="text-xs text-gray-400">{(file.size/1024/1024).toFixed(1)} MB</p>
                    </div>
                    <button onClick={() => { setFile(null); setImage(null); fileRef2.current = null; imageRef2.current = null; if(fileRef.current) fileRef.current.value = ''; }}
                      className="text-xs text-red-500 hover:text-red-700 px-2 py-1">移除</button>
                  </div>
                  {mode === 'image' && image && <img src={image} alt="预览" className="max-h-48 rounded-xl mx-auto" />}
                  <textarea value={content} onChange={(e) => setContent(e.target.value)}
                    placeholder="(可选) 补充描述文字，帮助 AI 更准确分析..."
                    rows={3}
                    className={`w-full border border-gray-200 dark:border-neutral-600 rounded-xl p-3 text-sm focus:outline-none resize-none ${inputBg}`}
                  />
                  {mode !== 'image' && (
                    <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl p-3">
                      <p className="text-[10px] sm:text-xs text-blue-700 dark:text-blue-300">
                        {mode === 'audio' ? '🎵 已支持检测：ElevenLabs / FishAudio / GPT-SoVITS / Suno / Udio 等主流 AI 音频模型。上传后填写描述可获得更精准结果。' :
                         '🎬 已支持检测：Sora / Runway / Kling / Pika / 可灵 等主流 AI 视频模型。上传后填写描述可获得更精准结果。'}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div onClick={() => fileRef.current?.click()}
                  className="border-2 border-dashed border-gray-200 dark:border-neutral-600 rounded-xl p-8 sm:p-12 text-center cursor-pointer hover:border-[#DC3E3E]/30 hover:bg-red-50/10 active:bg-red-50/20 transition-colors">
                  <div className="text-3xl mb-2">{{image:'🖼️',audio:'🎵',video:'🎬'}[mode]}</div>
                  <div className="text-sm text-gray-500 dark:text-neutral-400">点击上传{mode==='image'?'图片':mode==='audio'?'音频':'视频'}</div>
                  <div className="text-xs text-gray-400 mt-1">
                    {mode==='image'?'JPG/PNG/WebP':(mode==='audio'?'MP3/WAV/M4A':'MP4/MOV/AVI')} · 最大 50MB
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-3 sm:pt-4 border-t border-gray-50 dark:border-neutral-700 mt-3 sm:mt-4 gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-[10px] sm:text-xs text-gray-400 truncate">
                {mode === 'text' ? `${content.length} 字符` : mode === 'url' ? `${url.length} 字符` : file ? '文件就绪' : '请上传'}
              </span>
              {mode !== 'text' && (
                <div className="flex items-center gap-2">
                  <select value={tier} onChange={e=>setTier(e.target.value as any)}
                    className="text-[10px] sm:text-xs bg-gray-50 dark:bg-neutral-700 border-0 rounded-lg px-2 py-1 text-gray-600 dark:text-neutral-300 focus:outline-none">
                    <option value="standard">标准模式（约{mode==='image'?'80%':mode==='audio'?'70%':'65%'}准确率·免费）</option>
                    <option value="pro">高精度模式（约{mode==='image'?'90%':mode==='audio'?'99.5%':'90%'}准确率·推荐）</option>
                  </select>
                </div>
              )}
            </div>
            <button onClick={detect} disabled={loading || (mode==='text'&&content.trim().length<10)||(mode==='url'&&url.trim().length<5)||((mode==='image'||mode==='audio'||mode==='video')&&!file)}
              className="px-6 sm:px-8 py-2.5 bg-[#DC3E3E] text-white rounded-xl font-medium hover:bg-[#C53030] disabled:opacity-40 disabled:cursor-not-allowed transition-all text-sm whitespace-nowrap">
              {loading ? '检测中...' : '开始检测'}
            </button>
          </div>
        </div>

        {/* ── Violation Warnings ── */}
        {localViolations.length > 0 && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 sm:p-5 mb-4 sm:mb-6">
            <h3 className="text-sm sm:text-base font-semibold text-red-700 dark:text-red-400 mb-3">🛡️ 违规内容预警（本地规则）</h3>
            <div className="space-y-2">{localViolations.map((v, i) => (
              <div key={i} className="bg-white dark:bg-neutral-800 rounded-lg p-2.5 sm:p-3 border border-red-100 dark:border-red-900">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className={`text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded ${v.severity==='高'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{v.category}</span>
                  <span className={`text-[10px] sm:text-xs ${v.severity==='高'?'text-red-500':'text-amber-500'}`}>{v.severity}风险</span>
                </div>
                <p className="text-[10px] sm:text-xs text-gray-600 dark:text-neutral-400 mb-1">检测到: <span className="text-red-600 font-medium">{v.keyword}</span></p>
                <p className="text-[10px] sm:text-xs text-gray-500 dark:text-neutral-500">💡 {v.suggestion}</p>
              </div>
            ))}</div>
          </div>
        )}

        {error && <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-3 sm:p-4 mb-4 sm:mb-6 text-red-700 dark:text-red-400 text-sm">{error}</div>}

        {/* ── Results ── */}
        {result && (
          <div className="space-y-4 sm:space-y-6">
            {result.note && (
              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 rounded-xl p-3 sm:p-4">
                <p className="text-[10px] sm:text-xs text-amber-800 dark:text-amber-300">{result.note}</p>
              </div>
            )}

            <div className={`rounded-2xl border p-6 sm:p-8 text-center ${sbg(result.overall_score)}`}>
              {result.platform && <div className="text-xs text-gray-400 mb-2">检测平台：{result.platform}</div>}
              <div className="text-xs sm:text-sm text-gray-500 mb-1">综合真实度评分</div>
              <div className={`text-5xl sm:text-7xl font-bold mb-2 ${sc(result.overall_score)}`}>{result.overall_score}</div>
              <div className={`text-base sm:text-lg font-medium ${sc(result.overall_score)}`}>{slbl(result.overall_score)}</div>
            </div>

            {result.ai_detection && result.originality && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {[
                  { t:'🤖 AI 生成检测', d:result.ai_detection },
                  { t:'📋 原创度检测', d:result.originality },
                ].map((sec, i) => (
                  <div key={i} className={`${cardBg} border rounded-xl p-4 sm:p-5`}>
                    <div className="text-[10px] sm:text-xs text-gray-400 mb-1">{sec.t}</div>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`text-base sm:text-lg font-bold ${sec.d.score >= 80 ? 'text-emerald-500' : 'text-red-500'}`}>{sec.d.label}</span>
                      <span className="text-xs sm:text-sm text-gray-400">{sec.d.score} 分</span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-neutral-400">{sec.d.analysis}</p>
                  </div>
                ))}
              </div>
            )}

            {result.compliance && (
              <div className={`rounded-xl border p-4 sm:p-5 ${result.compliance.overall === '合规' ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200' : 'bg-red-50 dark:bg-red-900/20 border-red-200'}`}>
                <h3 className="text-sm sm:text-base font-semibold mb-2">🛡️ AI 违规审查：<span className={result.compliance.overall === '合规' ? 'text-emerald-600' : 'text-red-600'}>{result.compliance.overall}</span></h3>
                {result.compliance.violations?.length > 0 && <div className="space-y-2">{result.compliance.violations.map((v, i) => (
                  <div key={i} className="bg-white dark:bg-neutral-800 rounded-lg p-2.5 sm:p-3 border border-red-100 dark:border-red-900">
                    <span className={`text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded ${v.severity==='高'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{v.category}</span>
                    <p className="text-[10px] sm:text-xs text-gray-500 dark:text-neutral-500 mt-1">💡 {v.suggestion}</p>
                  </div>
                ))}</div>}
                {(!result.compliance.violations || result.compliance.violations.length===0) && <p className="text-xs sm:text-sm text-emerald-600">未发现违规内容</p>}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {Object.entries(result.dimensions || {}).map(([key, dim]) => (
                <div key={key} className={`${cardBg} border rounded-xl p-4 sm:p-5`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-xs sm:text-sm font-medium ${textMain}`}>{DIM_LABELS[key] || key}</span>
                    <span className={`text-base sm:text-lg font-bold ${sc(dim.score)}`}>{dim.score}</span>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-neutral-700 rounded-full h-1.5 mb-2"><div className="h-1.5 rounded-full bg-[#DC3E3E] transition-all" style={{ width: `${dim.score}%`, opacity: dim.score / 100 }} /></div>
                  <p className="text-[10px] sm:text-xs text-gray-500 dark:text-neutral-400 leading-relaxed">{dim.analysis}</p>
                </div>
              ))}
            </div>

            {result.ai_traces?.filter(t => t.location && t.content).length > 0 && (
              <div className={`${cardBg} border rounded-xl p-4 sm:p-6`}>
                <h3 className={`text-sm sm:text-base font-semibold mb-3 ${textMain}`}>AI 痕迹标记</h3>
                <div className="space-y-2 sm:space-y-3">{result.ai_traces.filter(t => t.location && t.content).map((trace, i) => (
                  <div key={i} className="bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 rounded-lg p-2.5 sm:p-3">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-[10px] sm:text-xs font-medium text-amber-800 bg-amber-100 px-1.5 sm:px-2 py-0.5 rounded">{trace.location}</span>
                      <span className="text-[10px] sm:text-xs text-amber-800 dark:text-amber-300">{trace.reason}</span>
                    </div>
                    <p className={`text-xs sm:text-sm mt-1 ${textMain}`}>「{trace.content}」</p>
                  </div>
                ))}</div>
              </div>
            )}

            {result.suggestions && (
              <div className={`${cardBg} border rounded-xl p-4 sm:p-6`}>
                <h3 className={`text-sm sm:text-base font-semibold mb-2 ${textMain}`}>💡 优化建议</h3>
                <p className="text-xs sm:text-sm text-gray-600 dark:text-neutral-400 leading-relaxed">{result.suggestions}</p>
              </div>
            )}

            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 rounded-xl p-3 sm:p-4 text-center">
              <p className="text-[10px] sm:text-xs text-amber-800 dark:text-amber-300">⚠ 本结果由 AI（DeepSeek）自动生成，仅供参考。违规检测基于规则+AI，最终以平台审核为准。</p>
            </div>
          </div>
        )}

        {/* ── History ── */}
        <div className="mt-8 sm:mt-12">
          <button onClick={() => setShowHistory(!showHistory)}
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 dark:text-neutral-400 font-medium mx-auto transition-colors">
            📋 检测历史 {history.length > 0 && `(${history.length})`}
            <span className={`text-xs transition-transform ${showHistory ? 'rotate-90' : ''}`}>›</span>
          </button>
          {showHistory && (
            <div className="mt-4 space-y-2 max-h-96 overflow-y-auto">
              {history.length === 0 ? (
                <p className="text-center text-xs text-gray-400 py-8">暂无检测记录</p>
              ) : (
                history.map(item => (
                  <div key={item.id} className={`${cardBg} border rounded-xl p-3 sm:p-4 flex items-center justify-between gap-3`}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className={`text-xs font-bold ${sc(item.score)}`}>{item.score} 分</span>
                        {item.platform && <span className="text-[10px] text-gray-400 bg-gray-50 dark:bg-neutral-700 px-1.5 py-0.5 rounded">{item.platform}</span>}
                        <span className="text-[10px] text-gray-400">{MODES.find(m=>m.k===item.mode)?.icon}</span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-neutral-400 truncate">{item.content}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">{new Date(item.time).toLocaleString('zh-CN')}</p>
                    </div>
                    <button onClick={() => deleteHistory(item.id)} className="text-xs text-gray-400 hover:text-red-500 shrink-0">删除</button>
                  </div>
                ))
              )}
              {history.length > 0 && (
                <button onClick={() => { saveHistory([]); setHistory([]); }}
                  className="w-full py-2 text-xs text-red-400 hover:text-red-600 transition-colors">清空全部历史</button>
              )}
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        <footer className="mt-12 sm:mt-16 border-t border-gray-100 dark:border-neutral-800 py-6 sm:py-8">
          <div className="text-center space-y-2">
            <p className="text-[10px] sm:text-xs text-gray-400">真知 · 李钦茂AI训练营 · 2026</p>
            <p className="text-[10px] sm:text-xs text-gray-400">合作邮箱：8768033@qq.com</p>
            <p className="text-[10px] sm:text-xs">
              <a href="mailto:8768033@qq.com" className="text-gray-400 hover:text-[#DC3E3E] transition-colors">反馈与举报</a>
            </p>
          </div>
        </footer>
      </div>
    </main>
  );
}
