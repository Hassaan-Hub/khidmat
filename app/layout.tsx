import "./styles.css";
import Account from "./Account";

export const metadata = { title: "Khidmat | Food rescue in Karachi" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}

