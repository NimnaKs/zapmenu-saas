import './globals.css';

export const metadata = {
  title: 'MenuTap — Your menu, one scan away',
  description: 'Beautiful digital menus for restaurants worldwide. Create, publish and manage menus across your locations.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
