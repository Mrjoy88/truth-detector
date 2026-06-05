import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "真知 - 多平台内容真实度检测",
  description: "AI驱动的全平台内容检测工具，支持小红书/抖音/视频号/公众号/微博/知乎/B站，AI生成检测+原创度分析+违规内容识别",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
