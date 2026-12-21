import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "স্মার্ট ব্যাচেলর হোম",
  description:
    "স্মার্ট ব্যাচেলর হোম — থাকার ব্যবস্থা, ডাইনিং ও হাই-স্পিড ওয়াইফাইসহ পরিচালিত ব্যাচেলর আবাসন।",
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
