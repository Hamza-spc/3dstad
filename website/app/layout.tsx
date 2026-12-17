import "./globals.css";
export const metadata = {
  title: "WC 2030 MOROCCO · Football tickets",
  icons: { icon: "/morocco-64.png", apple: "/morocco-192.png" },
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
