import "./globals.css";
export const metadata = {
  title: "Tifo · Football tickets",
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
