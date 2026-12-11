import { Hero } from "@/components/Hero";
import { Nav } from "@/components/Nav";

export default function Home() {
  return (
    <div style={{ background: "var(--blue)" }}>
      <Nav />
      <main>
        <Hero />
      </main>
    </div>
  );
}
