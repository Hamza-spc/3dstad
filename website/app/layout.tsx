import "./globals.css";
export const metadata = {
  title: "WC 2030 MOROCCO · Football tickets",
  icons: { icon: "/favicon.svg" },
  description:
    "Choose a match and explore the view from your seat before booking a demo ticket.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
