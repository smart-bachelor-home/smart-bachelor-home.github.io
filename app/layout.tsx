import type { Metadata } from "next";
import "./globals.css";

const SITE_URL = "https://smart-bachelor-home.github.io";
const TITLE = "স্মার্ট ব্যাচেলর হোম";
const DESCRIPTION =
  "স্মার্ট ব্যাচেলর হোম — ব্যাচেলর আবাসন, ডাইনিং ও ওয়াইফাই সুবিধাসহ পরিচালিত থাকার ব্যবস্থা।";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    locale: "bn_BD",
    url: SITE_URL,
    siteName: TITLE,
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "স্মার্ট ব্যাচেলর হোম",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
