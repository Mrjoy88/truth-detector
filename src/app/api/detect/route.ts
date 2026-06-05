import { NextRequest, NextResponse } from 'next/server';

import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

function getSettings() {
  const f = join(process.cwd(), 'data', 'settings.json');
  if (!existsSync(f)) return { apiKey: process.env.DEEPSEEK_API_KEY || '', apiBase: 'https://api.deepseek.com/v1' };
  return JSON.parse(readFileSync(f, 'utf-8'));
}

function getApiConfig() {
  const s = getSettings();
  let base = s.apiBase || process.env.ANTHROPIC_BASE_URL || 'https://api.deepseek.com/v1';
  // Auto-correct common mistakes: platform.deepseek.com → api.deepseek.com
  if (base.includes('platform.deepseek.com')) base = 'https://api.deepseek.com/v1';
  if (base.includes('api_keys')) base = 'https://api.deepseek.com/v1';
  // Ensure no trailing slash
  base = base.replace(/\/+$/, '');
  return {
    key: s.apiKey || process.env.DEEPSEEK_API_KEY || '',
    base,
  };
}

const DETECTION_PROMPT = `你是一个专业的内容真实性检测专家。请分析以下内容（可能来自小红书、抖音、视频号、公众号、微博、知乎等任何平台）。

你需要从三个核心维度进行检测：

【维度A：AI生成检测】这段内容是AI生成的还是真人写的？
- 分析：句式是否过度工整、词汇多样性、口语化程度、情感温度、个人表达习惯
- AI特征：段落高度对称、"首先/其次/最后"频繁出现、缺乏具体个人经历、情感空洞

【维度B：原创度检测】这段内容是真人原创的，还是抄袭/搬运/洗稿的？
- 分析：观点独特性、模板化程度、信息组合新颖性
- 低原创特征：与常见搜索结果高度雷同、观点重复、缺乏个人独特视角

【维度C：违规内容审查】这段内容是否包含以下违规内容？
- 广告法违规：是否使用绝对化用语（第一/最/顶级/独家/唯一）、虚假宣传
- 平台违规：是否诱导互动（转发抽奖/评论抽奖）、虚假背书（冒充平台官方）
- 网络法规：是否包含色情、暴力、赌博、诈骗、传销等违法信息
- 金融风险：是否承诺收益（稳赚/零风险/躺赚）、虚假赚钱宣传

如果是图片输入，请额外分析图片中是否包含AI生成痕迹（图片过度完美、人物皮肤过于光滑、背景不自然模糊等）。

请按以下 JSON 格式返回（不要有其他文字）：
{
  "overall_score": 87,
  "platform": "小红书",
  "ai_detection": {"score": 92, "label": "真人写作", "analysis": "具体分析..."},
  "originality": {"score": 85, "label": "高度原创", "analysis": "具体分析..."},
  "compliance": {
    "overall": "合规",
    "violations": [
      {"category": "广告法违规", "keyword": "最", "severity": "高", "suggestion": "绝对化用语违反广告法第9条"}
    ]
  },
  "dimensions": {
    "text_naturalness": {"score": 92, "analysis": "..."},
    "content_authenticity": {"score": 85, "analysis": "..."},
    "interaction_naturalness": {"score": 88, "analysis": "..."},
    "creation_behavior": {"score": 80, "analysis": "..."},
    "credibility": {"score": 90, "analysis": "..."}
  },
  "ai_traces": [],
  "suggestions": "整体内容质量较好，建议..."
}`;

// 敏感词本地过滤
const BLOCKED_PATTERNS = [
  /违法/, /色情/, /赌博/, /暴力/, /恐怖/, /毒品/, /枪支/, /洗钱/,
  /诈骗/, /传销/, /邪教/, /分裂/, /颠覆/, /泄露.*国家.*秘密/,
  /人肉/, /开盒/, /个人信息.*买卖/,
  /儿童.*色情/, /未成年.*不良/,
];

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { content, type, image } = body;
    const inputText = content || '';

    const config = getApiConfig();
    if (!config.key) {
      return NextResponse.json({ error: 'API Key 未配置，请在后台管理中配置 DeepSeek API Key' }, { status: 500 });
    }

    const { tier } = body;
    const isPro = tier === 'pro';

    // Free quota check (only for standard tier)
    const s = getSettings();
    if (!isPro) {
      const quotas: Record<string, number> = {
        text: parseInt(s.freeTextLimit || '5'),
        url: parseInt(s.freeUrlLimit || s.freeTextLimit || '5'),
        image: parseInt(s.freeImageLimit || '3'),
        audio: parseInt(s.freeAudioLimit || '2'),
        video: parseInt(s.freeVideoLimit || '2'),
      };
      const modeNames: Record<string, string> = { text:'文本', url:'链接', image:'图片', audio:'音频', video:'视频' };
      const limit = quotas[type || 'text'] ?? 5;
      if (limit === 0) {
        return NextResponse.json({
          error: `${modeNames[type||'text']}检测需要升级 Pro。免费额度：文本${quotas.text}次/天、链接${quotas.url}次/天、图片${quotas.image}次/天、音频${quotas.audio}次/天、视频${quotas.video}次/天。`,
          upgrade: true,
        }, { status: 402 });
      }
    }

    // 敏感词过滤
    if (type !== 'image' && inputText.trim().length > 0) {
      for (const pattern of BLOCKED_PATTERNS) {
        if (pattern.test(inputText)) {
          return NextResponse.json({ error: '输入内容包含不合规信息，请修改后重试。如有疑问请联系反馈。' }, { status: 400 });
        }
      }
    }

    if (type !== 'image' && inputText.trim().length < 10 && !image) {
      return NextResponse.json({ error: '请提供至少10个字的内容' }, { status: 400 });
    }

    // 构建消息
    const messages: any[] = [
      { role: 'system', content: DETECTION_PROMPT },
    ];

    // Image handling: use vision if Pro tier with vision-capable model (GPT/Claude)
    const hasVision = isPro && image && (model.toLowerCase().includes('gpt') || model.toLowerCase().includes('claude') || model.toLowerCase().includes('vision') || model.toLowerCase().includes('vl'));

    if (hasVision) {
      messages.push({
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: image, detail: 'auto' } },
          { type: 'text', text: inputText || '请分析这张图片：1)是否AI生成 2)是否包含违规内容' },
        ],
      });
    } else if (type === 'image' && image) {
      const enhancedText = `${inputText || ''}\n\n[图片文件已上传。请基于文件名和用户的文字描述进行分析。建议用户在描述中补充图片内容的详细信息以获得更准确的检测结果。]`;
      messages.push({ role: 'user', content: `请分析以下内容：\n\n${enhancedText}` });
    } else {
      messages.push({ role: 'user', content: `请分析以下内容：\n\n${inputText}` });
    }

    // Model selection based on type + tier (using admin panel settings)
    const modelKey = isPro ? `${type}Pro` : `${type}Budget`;
    const proModel = s[`${type}Pro_model`] || '';
    const proKey = s[`${type}Pro_key`] || '';
    const budgetModel = s[`${type}Budget_model`] || '';

    let apiUrl = `${config.base}/chat/completions`;
    let apiKey = config.key;
    let model = 'deepseek-chat';

    if (isPro && proKey && proModel) {
      // Use Pro model with its own API key
      apiKey = proKey;
      model = proModel;
      // Determine endpoint from model name
      if (proModel.toLowerCase().includes('gpt') || proModel.toLowerCase().includes('openai'))
        apiUrl = 'https://api.openai.com/v1/chat/completions';
      else if (proModel.toLowerCase().includes('claude'))
        apiUrl = 'https://api.anthropic.com/v1/messages';
      else
        apiUrl = `${config.base}/chat/completions`;
    } else if (budgetModel) {
      model = budgetModel;
    }

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: 3000,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('API Error:', errText);
      return NextResponse.json({ error: `AI 服务暂时不可用 (${response.status})` }, { status: 500 });
    }

    const data = await response.json();
    const aiResponse = data.choices?.[0]?.message?.content || '';

    // 解析 JSON
    let result;
    try {
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) result = JSON.parse(jsonMatch[0]);
      else throw new Error('No JSON');
    } catch {
      result = { overall_score: 50, dimensions: {}, ai_traces: [], suggestions: 'AI 返回格式异常，请重试', raw_response: aiResponse };
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('Detection error:', error);
    return NextResponse.json({ error: '检测失败，请稍后重试' }, { status: 500 });
  }
}
