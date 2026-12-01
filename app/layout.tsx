import type { Metadata } from "next";
import "./globals.css";

const title = "電車で行ける駅マップ（Train Map）";
const description =
  "出発駅と時間を入力すると、首都圏（一都三県）で電車を使って時間内に行ける駅を地図に表示します。経路の表示や、2つの駅からの待ち合わせ駅探しもできます。所要時間は駅間距離からの推定です。";

// 公開先の URL（GitHub Actions で設定する）。SNS のプレビュー画像などの絶対 URL に使う。
// 画像の URL には basePath（/train-map）が自動で付くので、ここではオリジンだけを使う
const siteUrl = process.env.SITE_URL;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(new URL(siteUrl).origin) } : {}),
  title,
  description,
  openGraph: {
    title,
    description,
    type: "website",
    locale: "ja_JP",
    siteName: "Train Map",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
