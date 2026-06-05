'use client';
import { useState, useEffect } from 'react';

export default function AdminPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [pwd, setPwd] = useState('');
  const [adminKey, setAdminKey] = useState('');
  const [settings, setSettings] = useState<Record<string,string>>({});
  const [stats, setStats] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => { if (loggedIn) {
    fetch('/api/admin').then(r=>r.json()).then(setSettings);
    fetch('/api/admin/stats').then(r=>r.json()).then(setStats);
    fetch('/api/webhook/afdian').then(r=>r.json()).then(setOrders).catch(()=>{});
  }}, [loggedIn]);

  const login = async () => {
    setLoginError('');
    const res = await fetch('/api/admin/auth', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ password: pwd }) });
    const data = await res.json();
    if (data.success) { setLoggedIn(true); setAdminKey(pwd); } else { setLoginError('密码错误'); }
  };

  const save = async () => {
    setSaving(true);
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminKey: adminKey, ...settings }),
    });
    const data = await res.json();
    alert(data.success ? '✅ 保存成功！' : '❌ 保存失败: ' + (data.error || ''));
    setSaving(false);
  };

  if (!loggedIn) {
    return (
      <main className="min-h-screen bg-[#FAFAF8] flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-gray-100 p-8 w-96 shadow-sm">
          <h1 className="text-xl font-bold text-[#DC3E3E] mb-6">真知 · 管理后台</h1>
          <input type="password" value={pwd} onChange={e=>setPwd(e.target.value)} placeholder="输入管理密码"
            className="w-full px-4 py-3 bg-gray-50 rounded-xl text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#DC3E3E]/20 text-gray-800"
            onKeyDown={e=>e.key==='Enter'&&login()}/>
          <button onClick={login} className="w-full py-3 bg-[#DC3E3E] text-white rounded-xl text-sm font-medium">进入后台</button>
          {loginError && <p className="text-xs text-red-500 mt-2 text-center">{loginError}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAFAF8]">
      <header className="border-b border-gray-100 bg-white">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <h1 className="text-xl font-bold text-[#DC3E3E]">真知 · 管理后台</h1>
          <div className="flex gap-3">
            <a href="/" className="text-sm text-gray-500 hover:text-gray-700">← 返回前台</a>
            <button onClick={()=>setLoggedIn(false)} className="text-sm text-red-500">退出</button>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-4 sm:space-y-6">
        {/* 使用统计 */}
        <div className="bg-white rounded-xl border border-gray-100 p-4 sm:p-6">
          <h2 className="font-semibold text-gray-900 mb-1">📊 使用统计</h2>
          <p className="text-xs text-gray-400 mb-3 sm:mb-4">实时检测次数统计</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
            {[
              { v: stats.totalDetections||0, l: '总检测次数' },
              { v: stats.byType?.text||0, l: '文本检测' },
              { v: stats.byType?.url||0, l: '链接检测' },
              { v: stats.byType?.image||0, l: '图片检测' },
            ].map((s,i) => (
              <div key={i} className="bg-gray-50 rounded-xl p-4 text-center">
                <div className="text-2xl font-bold text-[#DC3E3E]">{s.v}</div>
                <div className="text-xs text-gray-500 mt-1">{s.l}</div>
              </div>
            ))}
          </div>
          {stats.lastDetection && <p className="text-xs text-gray-400 mt-3">最近一次检测：{new Date(stats.lastDetection).toLocaleString('zh-CN')}</p>}
        </div>

        {/* 付费记录 */}
        {orders.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 p-6">
            <h2 className="font-semibold text-gray-900 mb-1">💰 付费记录</h2>
            <p className="text-xs text-gray-400 mb-4">爱发电 Webhook 自动推送的订单</p>
            <div className="space-y-2">
              {orders.map((o: any, i: number) => (
                <div key={i} className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded-lg">
                  <div>
                    <span className="text-sm font-medium text-gray-900">¥{o.amount}</span>
                    <span className="text-xs text-gray-400 ml-3">{o.planTitle || '赞助'}</span>
                  </div>
                  <span className="text-xs text-gray-400">{new Date(o.receivedAt).toLocaleString('zh-CN')}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* API 配置 */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900 mb-1">🔑 API 密钥配置</h2>
          <p className="text-xs text-gray-400 mb-4">配置 DeepSeek API 密钥后，检测功能才能正常使用。密钥保存在服务器端，不会泄露给前端。</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">DeepSeek API Key</label>
              <input value={settings.apiKey||''} onChange={e=>setSettings({...settings,apiKey:e.target.value})}
                placeholder="sk-xxxxxxxxxxxxxxxx" type="password"
                className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#DC3E3E]/20"/>
              <p className="text-xs text-gray-400 mt-1">在 platform.deepseek.com → API Keys 获取。当前状态：{settings.apiKey ? '🟢 已配置 (' + settings.apiKey.slice(0,6) + '...)' : '🔴 未配置'}</p>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">API 地址（⚠️ 不要填网页地址）</label>
              <input value={settings.apiBase||'https://api.deepseek.com/v1'} onChange={e=>setSettings({...settings,apiBase:e.target.value})}
                placeholder="https://api.deepseek.com/v1"
                className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#DC3E3E]/20"/>
              <p className="text-xs text-gray-400 mt-1">✅ 正确: https://api.deepseek.com/v1 ｜ ❌ 错误: https://platform.deepseek.com/api_keys（那是网页地址）</p>
            </div>
          </div>
        </div>

        {/* 多模型配置 */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900 mb-1">🤖 多模型配置</h2>
          <p className="text-xs text-gray-400 mb-4">不同任务自动选择不同模型。文本检测用 deepseek-chat，图片检测用 deepseek-vl。也可配置其他视觉模型。</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">视觉模型（图片/视频）</label>
              <select value={settings.visionModel||'deepseek-vl'} onChange={e=>setSettings({...settings,visionModel:e.target.value})}
                className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 focus:outline-none">
                <option value="deepseek-vl">DeepSeek VL（默认，便宜）</option>
                <option value="gpt-4o">GPT-4o（OpenAI，最强）</option>
                <option value="claude-3-opus">Claude 3 Opus（Anthropic）</option>
                <option value="moonshot-v1-vision">Kimi 视觉（月之暗面）</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">视觉模型 API Key（可选）</label>
              <input value={settings.visionApiKey||''} onChange={e=>setSettings({...settings,visionApiKey:e.target.value})}
                placeholder="留空则使用上方 DeepSeek Key"
                type="password" className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 font-mono focus:outline-none"/>
              <p className="text-xs text-gray-400 mt-1">如配置了 GPT-4o/Claude Key，图片/视频检测将使用该模型</p>
            </div>
          </div>
        </div>

        {/* 高级检测 API */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900 mb-1">🔬 高级检测 API（音频/视频专用）</h2>
          <p className="text-xs text-gray-400 mb-4">如需更高精度的音频/视频 AI 检测，可配置专用检测 API。推荐 Reality Defender（50次/月免费）或 Resemble AI。</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">音频/视频检测 API Key</label>
              <input value={settings.deepfakeApiKey||''} onChange={e=>setSettings({...settings,deepfakeApiKey:e.target.value})}
                type="password" className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 font-mono focus:outline-none"/>
              <p className="text-[10px] text-gray-400 mt-1">Reality Defender: realitydefender.com · Resemble AI: resemble.ai</p>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">邀请奖励（每次邀请）</label>
              <input value={settings.referralCredits||'3'} onChange={e=>setSettings({...settings,referralCredits:e.target.value})}
                className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 text-center focus:outline-none"/>
              <p className="text-[10px] text-gray-400 mt-1">被邀请用户首次使用后，邀请人获得额外检测次数</p>
            </div>
          </div>
        </div>

        {/* 模型配置表 */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900 mb-1">🧠 检测模型配置（按检测类型）</h2>
          <p className="text-xs text-gray-400 mb-4">为每种检测类型配置不同精度的模型。用户在前台可选择使用哪个模型。留空则使用默认 DeepSeek。</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-100 text-gray-500">
                  <th className="text-left py-2 pr-2">检测类型</th>
                  <th className="text-left py-2 pr-2">推荐模型</th>
                  <th className="text-left py-2 pr-2">准确率</th>
                  <th className="text-left py-2 pr-2">成本</th>
                  <th className="text-left py-2">API Key</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { k:'imgBudget', type:'图片', model:'DeepSeek VL', acc:'~80%', cost:'~¥0.01/次', rec:'性价比之选' },
                  { k:'imgPro', type:'图片(高精度)', model:'GPT-4V / Claude', acc:'~90%', cost:'~$0.03/次', rec:'推荐' },
                  { k:'audioBudget', type:'音频', model:'DeepSeek(文本分析)', acc:'~70%', cost:'~¥0.01/次', rec:'入门' },
                  { k:'audioPro', type:'音频(高精度)', model:'Reality Defender', acc:'99.5%', cost:'50次/月免费', rec:'推荐' },
                  { k:'videoBudget', type:'视频', model:'DeepSeek(文本分析)', acc:'~65%', cost:'~¥0.01/次', rec:'入门' },
                  { k:'videoPro', type:'视频(高精度)', model:'腾讯云视频AI', acc:'~90%', cost:'¥0.22/分钟', rec:'推荐' },
                ].map(row => (
                  <tr key={row.k} className="border-b border-gray-50">
                    <td className="py-2 pr-2 font-medium text-gray-700">{row.type}</td>
                    <td className="py-2 pr-2">
                      <input value={settings[row.k+'_model']||row.model} onChange={e=>setSettings({...settings,[row.k+'_model']:e.target.value})}
                        className="w-full px-2 py-1.5 bg-gray-50 rounded text-xs font-mono focus:outline-none"/>
                    </td>
                    <td className="py-2 pr-2">
                      <input value={settings[row.k+'_acc']||row.acc} onChange={e=>setSettings({...settings,[row.k+'_acc']:e.target.value})}
                        className="w-16 px-2 py-1.5 bg-gray-50 rounded text-xs text-center focus:outline-none"/>
                    </td>
                    <td className="py-2 pr-2">
                      <input value={settings[row.k+'_cost']||row.cost} onChange={e=>setSettings({...settings,[row.k+'_cost']:e.target.value})}
                        className="w-24 px-2 py-1.5 bg-gray-50 rounded text-xs focus:outline-none"/>
                    </td>
                    <td className="py-2">
                      <input value={settings[row.k+'_key']||''} onChange={e=>setSettings({...settings,[row.k+'_key']:e.target.value})}
                        placeholder="选填" type="password"
                        className="w-24 px-2 py-1.5 bg-gray-50 rounded text-xs font-mono focus:outline-none"/>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-gray-400 mt-2">💡 用户在前台可选择"标准模式"（免费额度）或"高精度模式"（消耗Pro额度）。高精度模式的 API Key 在此配置。</p>
        </div>

        {/* 免费额度设置 */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900 mb-1">🎯 免费额度</h2>
          <p className="text-xs text-gray-400 mb-4">控制免费用户的每日检测次数。超额后提示升级 Pro。</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { k:'freeTextLimit', l:'文本', d:'5' },
              { k:'freeUrlLimit', l:'链接', d:'5' },
              { k:'freeImageLimit', l:'图片', d:'3' },
              { k:'freeAudioLimit', l:'音频', d:'2' },
              { k:'freeVideoLimit', l:'视频', d:'2' },
            ].map(item => (
              <div key={item.k}>
                <label className="text-[10px] text-gray-500 mb-1 block">{item.l}（每日）</label>
                <input value={settings[item.k]||item.d} onChange={e=>setSettings({...settings,[item.k]:e.target.value})}
                  className="w-full px-3 py-2 bg-gray-50 rounded-xl text-sm text-gray-800 text-center focus:outline-none"/>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-gray-400 mt-2">设 0 表示必须升级 Pro 才能使用。文本/链接默认 5 次/天免费。</p>
        </div>

        {/* 联系方式 */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900 mb-1">📧 联系方式</h2>
          <p className="text-xs text-gray-400 mb-4">显示在页面底部的联系信息。</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">合作邮箱</label>
              <input value={settings.contactEmail||''} onChange={e=>setSettings({...settings,contactEmail:e.target.value})}
                className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#DC3E3E]/20"/>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">爱发电链接</label>
              <input value={settings.afdianUrl||''} onChange={e=>setSettings({...settings,afdianUrl:e.target.value})}
                className="w-full px-4 py-2.5 bg-gray-50 rounded-xl text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#DC3E3E]/20"/>
            </div>
          </div>
        </div>

        {/* Save */}
        <button onClick={save} disabled={saving}
          className="w-full py-3 bg-[#DC3E3E] text-white rounded-xl text-sm font-medium hover:bg-[#C53030] disabled:opacity-50 transition-colors">
          {saving ? '保存中...' : '💾 保存所有设置'}
        </button>

        <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
          <p className="text-xs text-amber-700">
            💡 提示：API 密钥保存在服务器端的 data/settings.json 文件中。保存后即可在前台使用检测功能。如遇问题请检查：(1) 密钥是否有效 (2) 账户余额是否充足 (3) API 地址是否正确。
          </p>
        </div>
      </div>
    </main>
  );
}
